/**
 * The flyovers' structure (Ed, 2026-12-06): the elevated roads and their ramps read as concrete
 * decks of real depth, not paper-thin sheets.
 *
 * - The slab: an edge fascia under each barrier, `look.deckThickness` metres deep, its face streaked
 *   with grime, a strip light along it in the palette's edge colours (a few fittings dead or dim).
 * - The underside: the soffit (stained, worn concrete with joints at every cross-beam and a lamp
 *   under every other bay, some dead), box girders along the length, cross-beams between them.
 * - The piers: a pair of columns under a cap beam every 34 m, standing on the ground, never on
 *   your road where it runs below a side road, and never in a river (the bridges have their own).
 *
 * Every road ribbon (yours and the side roads) gets two meshes: the soffit, which shares the road's
 * own surface grid (so a side road's trimmed sheet trims it too), and the structure, everything else
 * merged into one geometry. Like the road they are shaped on the graphics card from the ribbon's
 * strip of edge samples: long pieces follow its edges and height along their length; the cross-beams
 * and piers are rigid pieces in slots 8.5 m apart that slide along the road with the distance ridden,
 * each reading the road at its own slot. The deck grows from nothing as a ramp leaves the ground, so
 * nothing ever reaches below the ground, and is left out where a river bridge (river.ts) or a broken
 * deck's own drawn edge (brokenDeck.ts) takes over. At thickness 0 nothing of it is drawn.
 * Built without Math.random, so a seeded run is unchanged.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyBend } from './bend';
import { SURFACES } from './surfaces';
import { GRAF_GLSL, grafUniforms, SQUARE_PIECES, WIDE_PIECES } from './graffiti';

/** How the structure is laid out. Depths are in slab thicknesses; widths and lengths in metres. */
export const DECK = {
  /** the slab, metres, at `look.deckThickness` 1.5: as deep as a broken deck's (brokenDeck.ts) */
  defaultThickness: 1.5,
  /** the girders reach this many slab depths below the slab (1.6 × 1.5 m = 2.4 m, as a broken deck's) */
  girders: 1.6,
  /** the fascia stands this far out past the road's edge, under the barrier (0.5 m wide) */
  fasciaOut: 0.6,
  /** its inner face this far out from the road's edge, clear of the barrier's inner face (which is at the edge) */
  fasciaInset: 0.02,
  /** cross-beams this far apart; a pier every `pierEvery` of them */
  slot: 8.5,
  pierEvery: 4,
  /** slots from this far behind the bikes, metres (a whole number of piers) */
  behind: 34,
  slots: 50,
  /** across the road: the girders' places, the piers' columns, the cap beam's ends */
  girderAt: [0.14, 0.38, 0.62, 0.86],
  columnAt: [0.25, 0.75],
  capFrom: 0.1,
  /** a pier stands only under a deck at least this high above the ground, metres */
  pierMin: 7,
} as const;
const PIER_SPAN = DECK.slot * DECK.pierEvery;
/** The structure's whole depth, in slabs: slab, girders, then the piers' cap beam. */
const GIRDER_BOTTOM = -1 - DECK.girders;
const CAP_BOTTOM = GIRDER_BOTTOM - 0.45;

/** Uniforms every deck shares: the slab, where the ground is, the slots' phase, the lights' colours. */
export class DeckLook {
  readonly uniforms = {
    /** slab thickness, metres (look.deckThickness); 0 draws nothing */
    uDeck: { value: 0 },
    /** the ground's height relative to the bikes */
    uGround: { value: 0 },
    /** how far the slots have slid: the distance ridden past the last whole pier span */
    uSlotPhase: { value: 0 },
    /** which pier span the slots start at (for each piece's own wear) */
    uSlotItem: { value: 0 },
    uDeckLightL: { value: new THREE.Color() },
    uDeckLightR: { value: new THREE.Color() },
    uDeckLamp: { value: new THREE.Color() },
    /** light thrown up under the decks by the street below and the city's glow (the scene's own lights barely reach) */
    uDeckBounce: { value: new THREE.Color() },
  };

  /** Slide the slots along with the distance ridden (worked out here in double precision). */
  update(thickness: number, dist: number, groundY: number): void {
    const u = this.uniforms;
    u.uDeck.value = thickness;
    u.uGround.value = groundY;
    const span = Math.floor(dist / PIER_SPAN);
    u.uSlotItem.value = span;
    u.uSlotPhase.value = dist - span * PIER_SPAN;
  }
}

const DECK_GLSL = /* glsl */ `
  uniform float uDeck;
  uniform float uGround;
  uniform vec2 uRiverZ;
  /** where a broken deck's own drawn edge takes over (D): x the slab from, y the girders and piers from, z to */
  uniform vec3 uDeckCut;
  /** How much of the deck's depth there is, 0..1, where the road is this high: none near the ground. */
  float deckK(float rise) {
    return clamp((rise - uGround - 0.8) / (uDeck * ${(-CAP_BOTTOM).toFixed(2)} + 2.0), 0.0, 1.0);
  }
  float deckHash(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }
  float deckNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = deckHash(i.x + i.y * 57.0), b = deckHash(i.x + 1.0 + i.y * 57.0);
    float c = deckHash(i.x + (i.y + 1.0) * 57.0), d = deckHash(i.x + 1.0 + (i.y + 1.0) * 57.0);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
`;

/**
 * Graffiti on the piers' columns (graffiti.ts): a piece on `share` of the faces, its foot this high, metres; `wide` and
 * `square` its width on a face 1.4 m across (larger since Ed, 2026-12-12), kept within `room` turned up to `tilt` radians.
 */
export const PIER_GRAF = { share: 0.45, foot: [0.6, 1.6] as const, wide: 1.36, square: 1.3, room: 1.36, tilt: 0.12 };

/**
 * The piers' graffiti, in the structure's own shader: on each face of a column (1.4 m square) now and then a piece,
 * chosen by a hash of the pier, the column and the face, the right way round as seen from in front of that face.
 */
const PIER_GRAFFITI = /* glsl */ `
  vec3 grafC = vec3(0.0);
  float grafA = 0.0;
  {
    bool xFace = abs(abs(vPier.x) - 0.7) < 0.02;
    bool zFace = abs(abs(vPier.z) - 0.7) < 0.02;
    float face = xFace ? (vPier.x > 0.0 ? 0.0 : 1.0) : (vPier.z > 0.0 ? 2.0 : 3.0);
    float h1 = grafHash(vec2(vPier.w * 1.37 + face * 0.21, vDeckInfo.y * 13.0 + 5.0));
    float h2 = grafHash(vec2(vPier.w + face * 3.1, vDeckInfo.y * 7.0 + 61.0));
    bool square = h2 < 0.35;
    int piece = square ? ${SQUARE_PIECES[0]} + int(fract(h2 * 37.0) * ${SQUARE_PIECES.length.toFixed(1)}) : ${WIDE_PIECES[0]} + int(fract(h2 * 37.0) * ${WIDE_PIECES.length.toFixed(1)});
    float pw = square ? ${PIER_GRAF.square.toFixed(2)} : ${PIER_GRAF.wide.toFixed(2)};
    float ph = square ? pw : pw * 0.5;
    // turned a little about its middle, made smaller if need be so it stays on the face
    float tilt = (fract(h1 * 4099.0) * 2.0 - 1.0) * ${PIER_GRAF.tilt.toFixed(3)};
    float cs = cos(tilt), sn = sin(tilt);
    float k = min(1.0, ${PIER_GRAF.room.toFixed(2)} / (pw * cs + ph * abs(sn)));
    pw *= k;
    ph *= k;
    float foot = mix(${PIER_GRAF.foot[0].toFixed(2)}, ${PIER_GRAF.foot[1].toFixed(2)}, fract(h1 * 53.0));
    // across the face as seen from in front of it, centred
    float across = face < 0.5 ? -vPier.z : face < 1.5 ? vPier.z : face < 2.5 ? vPier.x : -vPier.x;
    float up = vPier.y - foot - ph * 0.5;
    vec2 local = vec2((across * cs + up * sn) / pw + 0.5, (-across * sn + up * cs) / ph + 0.5);
    vec4 t = texture2D(tGraf, grafPieceUV(piece, local));
    bool inside = local.x > 0.0 && local.x < 1.0 && local.y > 0.0 && local.y < 1.0;
    if (vPier.w >= 0.0 && (xFace || zFace) && inside && h1 < ${PIER_GRAF.share.toFixed(2)} && t.a > 0.5) {
      grafA = 1.0;
      grafC = grafPaint(t.rgb, int(fract(h1 * 91.0) * 16.0));
    }
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, grafC, grafA);
`;

/** One road ribbon's deck: its two meshes and the uniforms only it has. */
export interface Deck {
  soffit: THREE.Mesh;
  structure: THREE.Mesh;
  cut: { uDeckCut: { value: THREE.Vector3 } };
  /** hide or show both meshes */
  show(on: boolean): void;
}

type EdgeUniforms = { tEdges: { value: THREE.DataTexture }; uEdgeDist: { value: number } };

/** Per-vertex: x across the road (0 left edge, 1 right), y 1 if held to the ground, z the slot (-1 a long piece), w 1 a lit fascia face, 2 a pier. */
function tag(geo: THREE.BufferGeometry, across: number, ground: (y: number) => boolean, slot: number, kind: (n: THREE.Vector3) => number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const a = new Float32Array(pos.count * 4);
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(nor, i);
    a.set([across, ground(pos.getY(i)) ? 1 : 0, slot, kind(n)], i * 4);
  }
  geo.setAttribute('aDeck', new THREE.BufferAttribute(a, 4));
  return geo;
}

/** A box from y0 down to y1 (y in slabs, or metres where held to the ground), x0..x1 metres, centred on z. */
function box(x0: number, x1: number, y0: number, y1: number, len: number, z: number, segs = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(x1 - x0, y0 - y1, len, 1, 1, segs);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, z);
  return g;
}

/**
 * The structure's geometry: the long pieces (fascias, girders) along the whole road, `length` metres
 * centred on `z`, cut `along` times; and the slots of cross-beams and piers.
 */
export function structureGeometry(length: number, z: number, along: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const never = () => false;
  // Fascias, standing a little proud of the barrier; the outer face carries the strip light. The inner face starts
  // 2 cm out from the road's edge: there the barrier's own inner face stands, and the fascia's top reaches a little
  // above the road, so the two fought in a thin line along the barrier's foot (the z-fight sweep, 2026-12-07). From
  // there it lies inside the barrier above the road and under the road below it, so nothing is seen differently.
  for (const side of [-1, 1]) {
    const g = box(side < 0 ? -DECK.fasciaOut : DECK.fasciaInset, side < 0 ? -DECK.fasciaInset : DECK.fasciaOut, 0.03, -1.06, length, z, along);
    parts.push(tag(g, side < 0 ? 0 : 1, never, -1, (n) => (n.x * side > 0.5 ? 1 : 0)));
  }
  // Box girders along the length, under the slab.
  for (const at of DECK.girderAt) parts.push(tag(box(-0.55, 0.55, -0.98, GIRDER_BOTTOM, length, z, along), at, never, -1, () => 0));
  // Slots: a cross-beam in each, and a pier in every `pierEvery`th.
  for (let s = 0; s < DECK.slots; s++) {
    for (const [from, to] of [[0.03, 0.5], [0.5, 0.97]]) {
      // Each half its own box, so it spans from the road's left to its middle, and middle to right.
      const g = box(-0.2, 0.2, -0.98, GIRDER_BOTTOM + 0.35, 0.4, 0);
      // Stretch it across: its two ends sit at different shares of the road's width.
      const pos = g.getAttribute('position');
      const a = new Float32Array(pos.count * 4);
      for (let i = 0; i < pos.count; i++) {
        a.set([pos.getX(i) < 0 ? from : to, 0, s, 0], i * 4);
        pos.setX(i, 0);
      }
      g.setAttribute('aDeck', new THREE.BufferAttribute(a, 4));
      parts.push(g);
    }
    if (s % DECK.pierEvery) continue;
    // The cap beam, under the girders, from one side of the road to the other.
    {
      const g = box(-1.1, 1.1, GIRDER_BOTTOM, CAP_BOTTOM, 2.2, 0);
      // (As the cross-beams: x becomes along the road, so the cap's ends sit at the road's shares.)
      const pos = g.getAttribute('position');
      const a = new Float32Array(pos.count * 4);
      for (let i = 0; i < pos.count; i++) {
        a.set([pos.getX(i) < 0 ? DECK.capFrom : 1 - DECK.capFrom, 0, s, 2], i * 4);
        pos.setX(i, 0);
      }
      g.setAttribute('aDeck', new THREE.BufferAttribute(a, 4));
      parts.push(g);
    }
    // The columns: from under the cap down into the ground.
    for (const at of DECK.columnAt) {
      // Built 1 high: its top is then held under the cap (y in slabs), its foot half a metre into the ground.
      const g = tag(box(-0.7, 0.7, 1, 0, 1.4, 0), at, (y) => y < 0.5, s, () => 2);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) > 0.5 ? CAP_BOTTOM : -0.5);
      parts.push(g);
    }
  }
  for (const p of parts) p.deleteAttribute('uv');
  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Build one road ribbon's deck. `roadGeo` and `roadZ` are its road surface's grid and where that lies;
 * `edgeGlsl` reads its edge samples (`roadEdges(D)`); `mainEdges`, for a side road, is your road's,
 * so its piers never stand on your lanes.
 */
export function buildDeck(opts: {
  look: DeckLook;
  edges: EdgeUniforms;
  edgeGlsl: string;
  riverGround: { uRiverZ: { value: THREE.Vector2 } };
  roadGeo: THREE.BufferGeometry;
  roadZ: number;
  /** the structure's geometry (`structureGeometry`), shared by every ribbon */
  structureGeo: THREE.BufferGeometry;
  mainEdges?: EdgeUniforms;
  /**
   * The ribbon's seam with a road merging into it (world.ts: the side it is on, -1 or 1, 0 none, and where the merge
   * opens), and how long the seam barrier's end piece is: the fascia on that side is left out along the end piece.
   */
  seam?: { uSeam: { value: THREE.Vector2 } };
  seamEnd?: number;
}): Deck {
  const { look, edges, edgeGlsl, riverGround } = opts;
  const cut = { uDeckCut: { value: new THREE.Vector3(1e9, 1e9, 1e9) } };
  const seam = opts.seam ?? { uSeam: { value: new THREE.Vector2(0, -1e6) } };
  const common = { ...look.uniforms, ...edges, ...riverGround, ...cut, ...seam };

  // --- The soffit: the road's own grid, seen from below, pushed down by the slab.
  const soffitMat = new THREE.MeshStandardMaterial({ color: 0x55525c, roughness: 0.96, metalness: 0, side: THREE.BackSide });
  // A side road's deck comes out of the far mist (bend.ts), as its road does.
  const mist = !!opts.mainEdges;
  soffitMat.userData.farMist = mist;
  soffitMat.customProgramCacheKey = () => `deck-soffit${mist ? ':mist' : ''}`;
  soffitMat.onBeforeCompile = (shader) => {
    applyBend(shader, soffitMat);
    Object.assign(shader.uniforms, common);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${edgeGlsl}${DECK_GLSL}\nvarying vec3 vDeckWorld;\nvarying float vDeckK;\nvoid main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // The plane lies flat, so its own z is height.
        vec4 deckEdge = roadEdges(uEdgeDist - (modelMatrix * vec4(transformed, 1.0)).z);
        vDeckK = deckK(deckEdge.z);
        transformed.z += deckEdge.z - uDeck * vDeckK;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vDeckWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${edgeGlsl}${DECK_GLSL}
        uniform vec3 uDeckLamp;
        uniform vec3 uDeckBounce;
        varying vec3 vDeckWorld;
        varying float vDeckK;
        void main() {
          float D = uEdgeDist - vDeckWorld.z;
          vec4 e = roadEdges(D);
          float x = vDeckWorld.x;
          // Under the road and its fascias only, where it is off the ground, not over a river, not past a broken edge.
          if (e.a < 0.5 || min(x - e.x, e.y - x) < -${DECK.fasciaOut.toFixed(2)} || vDeckK < 0.02) discard;
          if (vDeckWorld.z < uRiverZ.x && vDeckWorld.z > uRiverZ.y) discard;
          if (D > uDeckCut.x && D < uDeckCut.z) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // Worn concrete: mottled, water-stained in long tide marks, dark along the joints over each cross-beam.
          vec2 p = vec2(x, D);
          float n = deckNoise(p * vec2(0.45, 0.16)) * 0.6 + deckNoise(p * 1.9) * 0.4;
          float tone = mix(0.62, 1.12, n);
          float stain = smoothstep(0.58, 0.82, deckNoise(vec2(x * 0.3 + 7.0, D * 0.045)));
          tone *= 1.0 - 0.5 * stain;
          float joint = abs(fract(D / ${DECK.slot.toFixed(1)} + 0.5) - 0.5) * ${DECK.slot.toFixed(1)};
          tone *= mix(0.45, 1.0, smoothstep(0.05, 0.3, joint));
          // Pale leaching where water seeps through the joints.
          tone += 0.25 * smoothstep(0.7, 0.95, deckNoise(vec2(x * 1.3, D * 0.9))) * (1.0 - smoothstep(0.3, 1.4, joint));
          diffuseColor.rgb *= tone;
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          // A lamp under the middle of every other bay, its light pooled on the concrete round it; some are dead.
          float bayLen = ${(DECK.slot * 2).toFixed(1)};
          float bay = floor(D / bayLen + 0.25);
          float along = (fract(D / bayLen + 0.25) - 0.5) * bayLen;
          float across = x - (e.x + e.y) * 0.5;
          float h = deckHash(bay * 1.37 + 0.11);
          float alive = step(0.22, h) * mix(0.35, 1.0, step(0.34, h));
          float fitting = (1.0 - smoothstep(0.3, 0.36, abs(across))) * (1.0 - smoothstep(0.1, 0.14, abs(along)));
          float pool = exp(-(across * across * 0.08 + along * along * 0.1));
          totalEmissiveRadiance += uDeckLamp * alive * (fitting * 2.5 + pool * 0.35 * diffuseColor.rgb);
          totalEmissiveRadiance += uDeckBounce * diffuseColor.rgb;
        }`);
  };
  const soffit = new THREE.Mesh(opts.roadGeo, soffitMat);
  soffit.rotation.x = -Math.PI / 2;
  soffit.position.z = opts.roadZ;

  // --- The structure: fascias, girders, cross-beams and piers, one mesh.
  const side = !!opts.mainEdges;
  const structMat = new THREE.MeshStandardMaterial({ color: 0x5a5760, roughness: 0.9, metalness: 0.05 });
  structMat.userData.farMist = side;
  structMat.customProgramCacheKey = () => `deck-structure:${side ? 's' : 'm'}`;
  structMat.onBeforeCompile = (shader) => {
    applyBend(shader, structMat);
    Object.assign(shader.uniforms, common, grafUniforms, side ? { tMain: opts.mainEdges!.tEdges } : {});
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${edgeGlsl}${DECK_GLSL}
        uniform float uSlotPhase;
        ${side ? edgeGlsl.replace(/tEdges/g, 'tMain').replace('uniform float uEdgeDist;', '').replace('roadEdges', 'mainEdges') : ''}
        attribute vec4 aDeck;
        varying vec4 vDeckP;
        varying vec3 vDeckInfo;
        uniform float uSlotItem;
        varying vec4 vPier;
        void main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float slot = aDeck.z;
          float dRel;
          if (slot >= 0.0) {
            // A rigid piece in its slot, sliding along with the distance ridden.
            dRel = slot * ${DECK.slot.toFixed(2)} - ${DECK.behind.toFixed(1)} - uSlotPhase;
            transformed.z -= dRel;
          } else dRel = -(modelMatrix * vec4(transformed, 1.0)).z;
          float D = uEdgeDist + dRel;
          vec4 e = roadEdges(D);
          float k = deckK(e.z);
          float unitY = transformed.y;
          transformed.x += mix(e.x, e.y, aDeck.x);
          // The fascias' top (the only face above the slab's top) stands a fixed height above the road, clear of the
          // glows lying on it (surfaces.ts): scaled with the slab it stood 4.5 cm up and fought the lamps' pools of
          // light (4 cm) where a merge seam's barrier slopes away and leaves it bare (Ed, seed 77578, 2026-12-08).
          transformed.y = aDeck.y > 0.5 ? uGround + transformed.y : unitY > 0.0 ? e.z + ${SURFACES.fasciaTop.lift.toFixed(3)} : e.z + transformed.y * uDeck * k;
          vDeckP = vec4(D, transformed.x, unitY, -dRel);
          vDeckInfo = vec3(aDeck.w, aDeck.x, slot >= 0.0 ? 1.0 : e.a * min(1.0, k * 50.0));
          if (slot >= 0.0) {
            bool gone = e.a < 0.5 || k < 0.02 || (-dRel < uRiverZ.x && -dRel > uRiverZ.y) || (D > uDeckCut.y && D < uDeckCut.z);
            if (aDeck.w > 1.5) {
              // A pier stands only under a deck well off the ground${side ? ', and never on your road below' : ''}.
              gone = gone || e.z - uGround < ${DECK.pierMin.toFixed(1)};
              ${side ? `vec4 m = mainEdges(D);
              float l = mix(e.x, e.y, ${DECK.capFrom.toFixed(2)}) - 1.5, r = mix(e.x, e.y, ${(1 - DECK.capFrom).toFixed(2)}) + 1.5;
              gone = gone || (m.a > 0.5 && m.z < e.z - 3.0 && r > m.x && l < m.y);` : ''}
            }
            // Nothing of this piece: every corner to one point.
            if (gone) transformed = vec3(0.0, uGround - 50.0, 0.0);
          }
          // A pier's column (graffiti.ts): where on its faces, how high above the ground, and which pier (it stays one pier as the slots slide).
          vPier = aDeck.w > 1.5 && abs(position.x) > 0.1
            ? vec4(position.x, transformed.y - uGround, position.z, uSlotItem + floor(aDeck.z / ${DECK.pierEvery.toFixed(1)} + 0.5))
            : vec4(0.0, 0.0, 0.0, -1.0);
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${edgeGlsl}${DECK_GLSL}
        uniform vec3 uDeckLightL;
        uniform vec2 uSeam;
        uniform vec3 uDeckLightR;
        uniform vec3 uDeckBounce;
        varying vec4 vDeckP;
        varying vec3 vDeckInfo;
        varying vec4 vPier;
        uniform sampler2D tGraf;
        ${GRAF_GLSL}
        void main() {
          float D = vDeckP.x;
          bool fascia = vDeckInfo.x > 0.5 && vDeckInfo.x < 1.5;
          // Long pieces: only where the road is, off the ground, not over a river, not past a broken edge.
          if (vDeckInfo.z < 0.5) discard;
          if (vDeckP.w < uRiverZ.x && vDeckP.w > uRiverZ.y) discard;
          if (D > (vDeckInfo.x < 1.5 && abs(vDeckInfo.y - 0.5) > 0.49 ? uDeckCut.x : uDeckCut.y) && D < uDeckCut.z) discard;
          if (abs(vDeckInfo.y - 0.5) > 0.49) {
            // A fascia never runs across the lanes where the road suddenly changes width (as the barriers).
            float left = step(vDeckInfo.y, 0.5);
            vec4 eP = roadEdges(D - 15.0), eA = roadEdges(D - 5.0), eB = roadEdges(D + 5.0), eN = roadEdges(D + 15.0);
            vec2 now = left > 0.5 ? vec2(eB.x - eA.x, max(abs(eA.x - eP.x), abs(eN.x - eB.x))) : vec2(eB.y - eA.y, max(abs(eA.y - eP.y), abs(eN.y - eB.y)));
            if (abs(now.x) - now.y > 1.2) discard;
            // Nor along a merge's seam where the seam barrier's end piece slopes away (world.ts): there two decks meet at
            // one height, and the fascias' tops, standing a little above the road, showed as a dark block and a stray
            // strip light as the barrier went down (Ed's "graphical bug on the road just as the road joined", 2026-12-13).
            if (uSeam.x != 0.0 && (uSeam.x < 0.0) == (left > 0.5) && D > uSeam.y - ${(opts.seamEnd ?? 50).toFixed(1)} && D < uSeam.y + 6.0) discard;
          }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // Worn concrete; the fascia's face streaked with grime running down from the lip and the light fittings.
          float n = deckNoise(vec2(vDeckP.y * 0.8 + vDeckP.z * 2.5, D * 0.5)) * 0.6 + deckNoise(vec2(vDeckP.y * 3.1, D * 2.7 + vDeckP.z * 4.0)) * 0.4;
          float tone = mix(0.62, 1.1, n);
          if (fascia) {
            float down = clamp(-vDeckP.z, 0.0, 1.0);
            float streak = smoothstep(0.45, 0.9, deckNoise(vec2(D * 1.7, 0.5)) * 0.7 + deckNoise(vec2(D * 6.0, vDeckP.z * 0.7)) * 0.3);
            tone *= 1.0 - 0.6 * streak * smoothstep(0.85, 1.0, down + 0.3 * streak) - 0.25 * streak * down;
            // a darker lip along the top, where the barrier's runoff stains it
            tone *= mix(0.7, 1.0, smoothstep(-0.12, -0.2, vDeckP.z));
          }
          diffuseColor.rgb *= tone;
        }`)
      .replace('#include <roughnessmap_fragment>', `${PIER_GRAFFITI}\n#include <roughnessmap_fragment>`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += grafC * grafA * 0.3;
        totalEmissiveRadiance += uDeckBounce * diffuseColor.rgb * (fascia ? 0.8 : 1.0);
        if (fascia) {
          // The strip light along the fascia, in the palette's edge colours: fittings 7 m long, some dim, a few dead.
          float band = 1.0 - smoothstep(0.035, 0.05, abs(vDeckP.z + 0.8));
          float seg = floor(D / 7.0);
          float h = deckHash(seg * 1.71 + vDeckInfo.y * 91.0);
          float lit = step(0.1, h) * mix(0.3, 1.0, step(0.26, h));
          float gap = step(0.04, fract(D / 7.0));
          totalEmissiveRadiance += mix(uDeckLightL, uDeckLightR, vDeckInfo.y) * band * lit * gap * 1.8;
        }`);
  };
  const structure = new THREE.Mesh(opts.structureGeo, structMat);
  for (const m of [soffit, structure]) {
    m.frustumCulled = false;
    m.visible = false;
  }
  return {
    soffit,
    structure,
    cut,
    show(on) {
      soffit.visible = structure.visible = on;
    },
  };
}
