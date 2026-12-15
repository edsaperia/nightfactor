/**
 * River crossings as drawn (where they fall is rivers.ts): the water, its quays, and the bridge that
 * carries the road over it. Five kinds of bridge (Ed, 2026-12-06: "feel free to design several kinds
 * of bridges"): a suspension bridge (two portal towers, swooping main cables, hangers), a cable-stayed
 * bridge (one tall H pylon with fans of straight stays), a run of three tied steel arches, a plain
 * causeway (the deck on low piers, nothing overhead) and an old through truss. Which a
 * crossing gets comes from the crossing itself (bridgeKind), so a seeded run always shows the same one.
 *
 * Cost: each kind is merged into one mesh per material (structure, lights, beacons), built once and
 * reused for every crossing of that kind; the water is one mesh and the quays one more. Only the
 * crossing in view is drawn, and nothing at all when none is (so the picture is exactly as before).
 * Everything is made quietly: Math.random is never moved on, so seeded runs draw as they did.
 *
 * Drawn in the bikes' frame like the rest of the world: z = 0 at the bikes, ahead is -z, the road
 * surface at y = 0. The water lies `RIVER.depth` below the ground, however high the road crosses.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeRng, range, chance, type Rng } from '../sim/rng';
import { applyBend } from './bend';
import { live, quietly, type Tints } from './colors';
import { cityLook, fadeFromMist } from './city';
import { bascule, bridgeKind, BRIDGE_KINDS, DRAWBRIDGE, leafAngle, RIVER, type BridgeKind, type Crossing } from './rivers';

/** A lane's width, metres (tuning.laneWidth): the lane paint on the drawbridge's leaves. */
const LANE = 3.0;
/** How far below the deck the legs, piers and quay walls reach: below the water, however high the road crosses. */
const DEEP = 70;
/** The quays run this far either side of the road (into the haze). */
const QUAY_REACH = 700;
/** metres ahead where a bridge is wholly in the mist: where it began to rise out of the haze before (city.ts's near row) */
const BRIDGE_MIST = 520;
/** How far ahead the next crossing's bridge is built (Rivers.update): beyond where it comes into view (700 m). */
const PREBUILD = 1300;

type V3 = [number, number, number];

/** How finely long pieces are cut along their length and wide ones across, metres (as the road and the ground are, world.ts). */
const ALONG_CUT = 3.4;
const ACROSS_CUT = 8;

/** Pieces of one bridge, by material, before merging. */
class Parts {
  structure: THREE.BufferGeometry[] = [];
  /** structure below the road surface (deck, piers, legs under the deck): left out of the wet-road reflection, which mirrors the road plane */
  under: THREE.BufferGeometry[] = [];
  lights: THREE.BufferGeometry[] = [];
  beacons: THREE.BufferGeometry[] = [];
  /** a running surface like the road's (the drawbridge's leaves, which carry the road), and the lane paint on it */
  surface: THREE.BufferGeometry[] = [];
  paint: THREE.BufferGeometry[] = [];

  /**
   * An axis-aligned box. Long boxes are cut along their length (and wide ones across) as finely as the
   * road is: the bend (bend.ts) moves only the corners, so a 300 m deck cut only at its ends bulged
   * metres up through the road it lies under.
   */
  box(list: THREE.BufferGeometry[], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
    const w = Math.abs(x1 - x0);
    const d = Math.abs(z1 - z0);
    const g = new THREE.BoxGeometry(w, Math.abs(y1 - y0), d, Math.max(1, Math.ceil(w / ACROSS_CUT)), 1, Math.max(1, Math.ceil(d / ALONG_CUT)));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    list.push(g);
  }

  /** A square beam `t` thick from a to b. */
  beam(list: THREE.BufferGeometry[], a: V3, b: V3, t: number): void {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    if (len < 1e-3) return;
    const g = new THREE.BoxGeometry(t, len, t, 1, Math.max(1, Math.ceil(len / ALONG_CUT)), 1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    g.applyQuaternion(q);
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    list.push(g);
  }

  /** A polyline of beams through `pts`; `lit` adds a thin light line along its top (some of it dead: the city is in decline). */
  rope(pts: V3[], t: number, r: Rng, lit = 0): void {
    for (let i = 1; i < pts.length; i++) {
      this.beam(this.structure, pts[i - 1], pts[i], t);
      if (lit > 0 && !chance(r, 0.12)) {
        const up = t / 2 + lit / 2;
        this.beam(this.lights, [pts[i - 1][0], pts[i - 1][1] + up, pts[i - 1][2]], [pts[i][0], pts[i][1] + up, pts[i][2]], lit);
      }
    }
  }
}

/** Merge a list into one geometry (empty lists give none). */
function merged(list: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!list.length) return null;
  const g = mergeGeometries(list, false)!;
  for (const p of list) p.dispose();
  return g;
}

/**
 * The deck every kind shares: a slab across the whole corridor (the road slides about on it), its
 * lit edges, and a parapet. `W` is half the corridor; the deck runs from z = 0 to z = -L.
 */
function deck(P: Parts, W: number, L: number, r: Rng, z0 = 0, z1 = -L): void {
  const x = W + 2.4;
  P.box(P.under, -x, x, -2.8, -0.12, z0, z1);
  for (const s of [-1, 1]) {
    // Fascia and its light strip, a few segments dead.
    P.box(P.under, s * x - 0.3, s * x + 0.3, -2.8, 0, z0, z1);
    P.box(P.structure, s * x - 0.3, s * x + 0.3, 0, 0.9, z0, z1);
    for (let z = z0; z > z1; z -= 20) if (!chance(r, 0.1)) P.box(P.lights, s * (x + 0.32) - 0.04, s * (x + 0.32) + 0.04, -1.2, -1.0, z, Math.max(z1, z - 20));
  }
}

/** metres of road one repeat of the road's texture covers (world.ts's ROAD_TILE) */
const ROAD_TILE = 16;
/** metres past the hinge over which a leaf's surface turns from facing up like the road to facing up off the leaf */
const HINGE_SOFT = 6.5;

/**
 * Make a leaf's running surface (in the leaf's own frame, hinged at the origin, reaching along -z, raised `theta`)
 * answer the light as the road does (Ed, 2026-12-10: the headlights looked "half cut off" at the hinge): the road's
 * texture laid in metres as the road's is, and over its first HINGE_SOFT metres its top facing up as the flat road
 * does at the hinge, turning to face up off the leaf. Before, the leaf met the road at a crease in the light, a hard
 * edge across every beam.
 */
function roadLikeSurface(g: THREE.BufferGeometry, theta: number): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const up = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / ROAD_TILE, -pos.getZ(i) / ROAD_TILE);
    if (nor.getY(i) < 0.9) continue;
    // The road's up, in the leaf's frame, at the hinge; the leaf's own up beyond HINGE_SOFT.
    const k = THREE.MathUtils.smoothstep(-pos.getZ(i), 0, HINGE_SOFT);
    up.set(0, Math.cos(theta * (1 - k)), -Math.sin(theta * (1 - k)));
    nor.setXYZ(i, up.x, up.y, up.z);
  }
}

/** Build some parts in their own frame, then move them into place with `m` (the drawbridge's leaves, raised about their hinges). */
function placed(P: Parts, m: THREE.Matrix4, build: (Q: Parts) => void): void {
  const Q = new Parts();
  build(Q);
  for (const key of ['structure', 'under', 'lights', 'beacons', 'surface', 'paint'] as const) {
    for (const g of Q[key]) P[key].push(g.applyMatrix4(m));
  }
}

/**
 * An open drawbridge (Ed, 2026-12-07: "let's have those open drawbridge jumps"): an old double-leaf bascule in
 * the middle of a low viaduct, left open, its two steel leaves raised part-way with their tips towards each other
 * over the channel. The road climbs the near leaf, the bikes leap the gap over an invisible hump of road
 * (drawbridge.ts) and land on the far leaf. Each leaf swings on a massive pier that holds its counterweight
 * (swung down into the pit), with an operator's tower on either side, its cabin lit and a beacon on top; red
 * warning lamps blink along each tip, and the traffic gates on the approaches stand open, one arm snapped.
 * The road is cut away from hinge to hinge (roadCut in bend.ts); the viaduct carries its own deck either side.
 */
function drawbridge(P: Parts, W: number, L: number, r: Rng, shape: Pick<Crossing, 'gap' | 'angle'> = {}): void {
  // (its own gap and angle where it was sized to the speed: crossings.ts shapeDrawbridge)
  const b = bascule({ start: 0, end: L, gap: shape.gap, angle: shape.angle });
  const nearZ = -b.nearHinge;
  const farZ = -b.farHinge;
  const x = W + 2.4;
  const theta = leafAngle(shape);
  // The viaduct either side of the bascule: the shared deck, on low piers every 25 m, a lit rail along each parapet.
  deck(P, W, L, r, 0, nearZ + 6);
  deck(P, W, L, r, farZ - 6, -L);
  for (let z = -12.5; z > -L; z -= 25) {
    if (z < nearZ + 18 && z > farZ - 18) continue;
    P.box(P.under, -x + 1, x - 1, -DEEP, -2.8, z + 1.4, z - 1.4);
    for (const s of [-1, 1]) if (!chance(r, 0.2)) P.box(P.lights, s * (x + 0.35) - 0.05, s * (x + 0.35) + 0.05, -4.4, -3.4, z + 0.3, z - 0.3);
  }
  // A leaf, in its own frame: hinged at the origin, reaching along -z, its running surface at y = 0.
  const leaf = (Q: Parts) => {
    const len = DRAWBRIDGE.leaf;
    // The road carries on up the leaf: its surface, worn lane paint (dashes on every lane line of the corridor, a
    // few gone) and a bright neon edge either side, so the leaf reads as road climbing into the air.
    Q.box(Q.structure, -x, x, -1.5, -0.08, 0, -len);
    Q.box(Q.surface, -x + 0.3, x - 0.3, -0.08, 0, 0, -len);
    roadLikeSurface(Q.surface[Q.surface.length - 1], theta);
    // (The corridor's lanes span W less the 0.7 m margin either side: world.ts.)
    for (let lx = -(W - 0.7) + LANE; lx < W - 0.7 - 0.5; lx += LANE) {
      for (let z = -1; z > -len + 3; z -= 7.5) if (!chance(r, 0.12)) Q.box(Q.paint, lx - 0.08, lx + 0.08, 0, 0.03, z, z - 3);
    }
    for (const s of [-1, 1]) Q.box(Q.lights, s * (W + 0.2) - 0.1, s * (W + 0.2) + 0.1, 0, 0.12, 0, -len);
    // Four girders under it, deepest at the hinge, and cross ribs between.
    for (const gx of [-0.75, -0.25, 0.25, 0.75]) Q.box(Q.structure, gx * x - 0.35, gx * x + 0.35, -3.4, -1.5, -0.5, -len + 0.5);
    for (let z = -4; z > -len; z -= 4) Q.box(Q.structure, -x + 0.6, x - 0.6, -2.6, -1.5, z + 0.25, z - 0.25);
    // Parapets, with a neon strip along each (a few lengths dead), and the counterweight's tail behind the hinge.
    for (const s of [-1, 1]) {
      Q.box(Q.structure, s * x - 0.3, s * x + 0.3, 0, 1.0, 0, -len);
      for (let z = 0; z > -len; z -= 8) if (!chance(r, 0.15)) Q.box(Q.lights, s * (x - 0.32) - 0.05, s * (x - 0.32) + 0.05, 1.0, 1.12, z, Math.max(-len, z - 8));
    }
    Q.box(Q.under, -x + 1.5, x - 1.5, -11, -1.5, 9, 1.2);
    // The steel lip at the tip, with red lamps blinking along it and a neon band across its face.
    Q.box(Q.structure, -x, x, -1.5, 0.08, -len + 1.2, -len);
    for (let lx = -x + 0.8; lx < x; lx += 1.6) Q.box(Q.beacons, lx - 0.22, lx + 0.22, 0.08, 0.36, -len + 0.5, -len + 0.1);
    Q.box(Q.lights, -x + 0.4, x - 0.4, -1.1, -0.5, -len - 0.02, -len - 0.1);
  };
  placed(P, new THREE.Matrix4().makeTranslation(0, 0, nearZ).multiply(new THREE.Matrix4().makeRotationX(theta)), leaf);
  placed(P, new THREE.Matrix4().makeTranslation(0, 0, farZ).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeRotationX(theta)), leaf);
  // The bascule piers: a massive block under each hinge, down into the water, holding the leaf's pit.
  for (const [hz, out] of [[nearZ, 1], [farZ, -1]] as const) {
    P.box(P.under, -x - 5, x + 5, -DEEP, -0.2, hz + out * 14, hz - out * 3);
    // Its top beside the road stands 0.6 m up; under the road it stays below the road's surface, as the viaduct's deck
    // does. It stood 0.6 m up across the whole road too, a steel kerb 6 to 14 m before each hinge that the bikes rode
    // through, its face lit square on by their headlights as bright half-discs cut off at the road (Ed, 2026-12-10).
    for (const s of [-1, 1]) P.box(P.structure, s * x, s * (x + 5), -0.2, 0.6, hz + out * 14, hz + out * 6);
    P.box(P.under, -x, x, -0.6, -0.12, hz + out * 14, hz + out * 6);
    // Fenders along the channel face, lit at the waterline.
    for (const s of [-1, 1]) if (!chance(r, 0.2)) P.box(P.lights, s * (x + 3) - 1.5, s * (x + 3) + 1.5, -RIVER.depth + 0.4, -RIVER.depth + 0.6, hz - out * 3.05, hz - out * 3.15);
    // An operator's tower either side: a shaft, a cabin with a lit band of windows (some dark), a beacon on top.
    for (const s of [-1, 1]) {
      const tx = s * (x + 4.2);
      const tz = hz + out * 8;
      P.box(P.structure, tx - 1.6, tx + 1.6, 0, 13, tz + 1.6, tz - 1.6);
      P.box(P.structure, tx - 2.6, tx + 2.6, 13, 17.5, tz + 2.4, tz - 2.4);
      P.box(P.structure, tx - 3, tx + 3, 17.5, 18.1, tz + 2.8, tz - 2.8);
      if (!chance(r, 0.25)) P.box(P.lights, tx - 2.65, tx + 2.65, 14.6, 15.8, tz + 2.45, tz - 2.45);
      P.box(P.beacons, tx - 0.4, tx + 0.4, 18.1, 18.9, tz + 0.4, tz - 0.4);
    }
  }
  // The traffic gates on each approach stand open: posts either side, their arms up (one snapped off short).
  for (const [gz, k] of [[nearZ + 34, 0], [farZ - 34, 1]] as const) {
    for (const s of [-1, 1]) {
      const gx = s * (x - 1.0);
      P.box(P.structure, gx - 0.35, gx + 0.35, 0, 1.5, gz + 0.35, gz - 0.35);
      const arm = s < 0 && k === 1 ? 1.6 : 5.5;
      P.box(P.structure, gx - 0.12, gx + 0.12, 1.5, 1.5 + arm, gz + 0.12, gz - 0.12);
      for (let y = 2; y < 1.5 + arm; y += 1.4) P.box(P.beacons, gx - 0.14, gx + 0.14, y, y + 0.5, gz + 0.14, gz - 0.14);
    }
  }
}

/** A suspension bridge: two portal towers in the water, main cables in a long swoop between them, hangers to the deck. */
function suspension(P: Parts, W: number, L: number, r: Rng): void {
  const legX = W + 4.2;
  const towers = [-62, -(L - 62)];
  const top = 78;
  for (const tz of towers) {
    for (const s of [-1, 1]) {
      const x = s * legX;
      // A leg tapering a little as it rises, from below the water.
      P.box(P.under, x - 2.2, x + 2.2, -DEEP, 0, tz + 2.8, tz - 2.8);
      P.box(P.structure, x - 1.8, x + 1.8, 0, top * 0.55, tz + 2.3, tz - 2.3);
      P.box(P.structure, x - 1.4, x + 1.4, top * 0.55, top + 2, tz + 1.8, tz - 1.8);
      // Light strips up the face towards the road, some dead.
      if (!chance(r, 0.15)) P.box(P.lights, x - s * 1.85 - 0.06, x - s * 1.85 + 0.06, 3, top * 0.55 - 1, tz + 0.9, tz + 1.1);
      if (!chance(r, 0.15)) P.box(P.lights, x - s * 1.45 - 0.06, x - s * 1.45 + 0.06, top * 0.55 + 1, top, tz + 0.9, tz + 1.1);
      // The saddle the cable rests on, and a beacon on top.
      P.box(P.structure, x - 1.6, x + 1.6, top + 2, top + 3.2, tz + 2.2, tz - 2.2);
      P.box(P.beacons, x - 0.5, x + 0.5, top + 3.2, top + 4.1, tz + 0.5, tz - 0.5);
    }
    // Portal beams, high over the road, each with a lit underside.
    for (const y of [34, 58, top - 2]) {
      P.box(P.structure, -legX - 1.5, legX + 1.5, y, y + 3, tz + 1.6, tz - 1.6);
      if (!chance(r, 0.2)) P.box(P.lights, -legX + 2, legX - 2, y - 0.08, y + 0.04, tz + 1.4, tz + 1.6);
    }
  }
  // Main cables: anchored on the quays, over the saddles, sagging to a few metres over the deck mid-span.
  const sag = 10;
  const yAt = (z: number): number => {
    const [t1, t2] = towers;
    if (z > t1) {
      // Back span: from the anchorage on the near quay up to the tower.
      const u = (z - t1) / (RIVER.bank + 4 - t1);
      return top + 2.6 - (top + 2.6 - 2) * Math.pow(u, 0.85);
    }
    if (z < t2) {
      const u = (t2 - z) / (t2 - (-L - RIVER.bank - 4));
      return top + 2.6 - (top + 2.6 - 2) * Math.pow(u, 0.85);
    }
    const u = (z - t1) / (t2 - t1);
    return sag + (top + 2.6 - sag) * (2 * u - 1) * (2 * u - 1);
  };
  for (const s of [-1, 1]) {
    const x = s * legX;
    const pts: V3[] = [];
    const from = RIVER.bank + 4;
    const to = -L - RIVER.bank - 4;
    for (let k = 0; k <= 48; k++) {
      const z = from + ((to - from) * k) / 48;
      pts.push([x, yAt(z), z]);
    }
    P.rope(pts, 0.8, r, 0.16);
    // Anchor blocks on the quays.
    for (const z of [from, to]) P.box(P.structure, x - 3, x + 3, 0, 3, z + 4, z - 4);
    // Hangers every 9 m, from the deck's edge up to the cable.
    for (let z = -6; z > -L + 6; z -= 9) {
      if (Math.abs(z - towers[0]) < 4 || Math.abs(z - towers[1]) < 4) continue;
      P.beam(P.structure, [x, 0.8, z], [x, yAt(z) - 0.4, z], 0.16);
    }
  }
}

/** A cable-stayed bridge: one tall H pylon mid-river, fans of straight stays down to the deck either side. */
function cableStayed(P: Parts, W: number, L: number, r: Rng): void {
  const legX = W + 4.5;
  const pz = -L / 2;
  const top = 112;
  for (const s of [-1, 1]) {
    const x = s * legX;
    // Legs lean in a touch towards the top.
    P.beam(P.under, [x, -DEEP, pz], [x, 0, pz], 5.5);
    P.beam(P.structure, [x, 0, pz], [x - s * 1.5, top, pz], 4.2);
    if (!chance(r, 0.15)) P.beam(P.lights, [x - s * 2.15, 4, pz + 1.2], [x - s * 3.4, top - 4, pz + 1.2], 0.14);
    P.box(P.beacons, x - s * 1.5 - 0.5, x - s * 1.5 + 0.5, top + 2, top + 2.9, pz + 0.5, pz - 0.5);
  }
  // Cross beams: one high over the road, one at the top.
  for (const y of [46, top - 3]) {
    const inset = (1.5 * y) / top;
    P.box(P.structure, -legX + inset - 1.5, legX - inset + 1.5, y, y + 3.4, pz + 2, pz - 2);
    if (!chance(r, 0.2)) P.box(P.lights, -legX + inset + 2, legX - inset - 2, y - 0.08, y + 0.04, pz + 1.8, pz + 2);
  }
  // Stays: from anchor points up the pylon to the deck's edge, a fan each way on each side. Every other one is lit.
  const n = 13;
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const y = 60 + (i / (n - 1)) * (top - 66);
      const reach = 16 + (i / (n - 1)) * (L / 2 - 20);
      const xTop = s * (legX - (1.5 * y) / top);
      for (const dir of [-1, 1]) {
        const a: V3 = [xTop, y, pz + dir * 1.5];
        const b: V3 = [s * (W + 3.2), 0.9, pz + dir * reach];
        P.beam(P.structure, a, b, 0.32);
        if (i % 2 === 0 && !chance(r, 0.15)) P.beam(P.lights, [a[0], a[1] + 0.3, a[2]], [b[0], b[1] + 0.3, b[2]], 0.09);
      }
    }
  }
  // Piers under the deck at the quarter points.
  for (const z of [-L / 4, (-3 * L) / 4]) P.box(P.under, -W - 1, W + 1, -DEEP, -2.8, z + 3, z - 3);
}

/** Three tied steel arches end to end, their ribs lit along the top, hangers down to the deck, piers between them. */
function arches(P: Parts, W: number, L: number, r: Rng): void {
  const ribX = W + 3.4;
  const spans = 3;
  const span = L / spans;
  const rise = 30;
  for (let k = 0; k < spans; k++) {
    const z0 = -k * span;
    const z1 = -(k + 1) * span;
    const yAt = (z: number) => {
      const u = (z - z0) / (z1 - z0);
      return 0.5 + rise * 4 * u * (1 - u);
    };
    for (const s of [-1, 1]) {
      const x = s * ribX;
      const pts: V3[] = [];
      for (let i = 0; i <= 24; i++) {
        const z = z0 + ((z1 - z0) * i) / 24;
        pts.push([x, yAt(z), z]);
      }
      P.rope(pts, 1.7, r, 0.2);
      // Hangers every 7 m.
      for (let z = z0 - 7; z > z1 + 5; z -= 7) P.beam(P.structure, [x, 0.8, z], [x, yAt(z) - 0.8, z], 0.18);
    }
    // Wind bracing between the ribs, only where it is high over the road.
    for (let i = 1; i < 8; i++) {
      const z = z0 + ((z1 - z0) * (i + 0.5)) / 9 + 0;
      const y = yAt(z);
      if (y < 22) continue;
      P.box(P.structure, -ribX, ribX, y - 0.5, y + 0.5, z + 0.5, z - 0.5);
      if (i % 2 === 0) P.beam(P.structure, [-ribX, y, z + 4], [ribX, y, z - 4], 0.5);
    }
    // Lamps on the rib crowns.
    for (const s of [-1, 1]) P.box(P.beacons, s * ribX - 0.5, s * ribX + 0.5, rise + 1.6, rise + 2.4, (z0 + z1) / 2 + 0.5, (z0 + z1) / 2 - 0.5);
  }
  // Piers where the arches meet, and at each end, down into the water.
  for (let k = 0; k <= spans; k++) {
    const z = -k * span;
    P.box(P.under, -ribX - 2.2, ribX + 2.2, -DEEP, -2.8, z + 3.5, z - 3.5);
    if (!chance(r, 0.2)) P.box(P.lights, -ribX - 2.3, ribX + 2.3, -3.6, -3.4, z + 3.6, z + 3.4);
  }
}

/**
 * A plain causeway (Ed, 2026-12-06): the deck on a long row of low piers and nothing overhead, so the
 * sky is as open as it gets. A lit rail along each parapet, a light on every pier's cutwater.
 */
function causeway(P: Parts, W: number, L: number, r: Rng): void {
  const x = W + 2.4;
  for (const s of [-1, 1]) {
    // A low rail on posts along each parapet, lit along its top (a few lengths dead).
    for (let z = -2; z > -L; z -= 6) P.box(P.structure, s * x - 0.12, s * x + 0.12, 0.9, 1.5, z + 0.12, z - 0.12);
    P.box(P.structure, s * x - 0.15, s * x + 0.15, 1.5, 1.7, 0, -L);
    for (let z = 0; z > -L; z -= 25) if (!chance(r, 0.12)) P.box(P.lights, s * x - 0.05, s * x + 0.05, 1.7, 1.8, z, Math.max(-L, z - 25));
  }
  // Piers every 25 m: a thick wall across the corridor with a pointed cutwater either side, down into the water.
  for (let z = -12.5; z > -L; z -= 25) {
    P.box(P.under, -x + 1, x - 1, -DEEP, -2.8, z + 1.6, z - 1.6);
    for (const s of [-1, 1]) {
      P.beam(P.under, [s * (x + 1.2), -DEEP, z], [s * (x + 1.2), -2.8, z], 2.6);
      if (!chance(r, 0.2)) P.box(P.lights, s * (x + 2.55) - 0.05, s * (x + 2.55) + 0.05, -4.4, -3.4, z + 0.3, z - 0.3);
    }
  }
}

/**
 * A through truss (Ed, 2026-12-06): an old steel Warren truss either side of the road, four spans on
 * piers, cross-braced overhead well clear of the lamps, a portal at each end of each span. Lit sparingly
 * along the top chords; more of it dead than on the newer bridges.
 */
function truss(P: Parts, W: number, L: number, r: Rng): void {
  const x = W + 3.0;
  const h = 11;
  const spans = 4;
  const span = L / spans;
  const panels = 8;
  for (let k = 0; k < spans; k++) {
    const z0 = -k * span - 0.6;
    const z1 = -(k + 1) * span + 0.6;
    const step = (z1 - z0) / panels;
    for (const s of [-1, 1]) {
      const sx = s * x;
      // Bottom and top chords.
      P.beam(P.structure, [sx, 0.6, z0], [sx, 0.6, z1], 0.9);
      P.beam(P.structure, [sx, h, z0 + step], [sx, h, z1 - step], 0.9);
      // End posts slope up to the top chord; then the diagonals zig-zag between the chords, with verticals.
      P.beam(P.structure, [sx, 0.6, z0], [sx, h, z0 + step], 0.8);
      P.beam(P.structure, [sx, 0.6, z1], [sx, h, z1 - step], 0.8);
      for (let i = 1; i < panels - 1; i++) {
        const za = z0 + i * step;
        const zb = za + step;
        if (i % 2 === 1) P.beam(P.structure, [sx, h, za], [sx, 0.6, zb], 0.5);
        else P.beam(P.structure, [sx, 0.6, za], [sx, h, zb], 0.5);
        P.beam(P.structure, [sx, 0.6, za], [sx, h, za], 0.35);
      }
      if (!chance(r, 0.3)) P.beam(P.lights, [sx, h + 0.55, z0 + step], [sx, h + 0.55, z1 - step], 0.12);
    }
    // Overhead: cross beams at every panel point, X-bracing between, a portal with a lit lintel at each end.
    for (let i = 1; i < panels; i++) {
      const z = z0 + i * step;
      P.box(P.structure, -x, x, h - 0.35, h + 0.35, z + 0.25, z - 0.25);
      if (i < panels - 1) {
        P.beam(P.structure, [-x, h, z], [x, h, z + step], 0.22);
        P.beam(P.structure, [x, h, z], [-x, h, z + step], 0.22);
      }
    }
    for (const z of [z0 + step, z1 - step]) {
      P.box(P.structure, -x, x, h - 1.6, h - 0.4, z + 0.3, z - 0.3);
      if (!chance(r, 0.25)) P.box(P.lights, -x + 1, x - 1, h - 1.7, h - 1.6, z + 0.32, z + 0.38);
    }
  }
  // Piers between the spans and at each end.
  for (let k = 0; k <= spans; k++) {
    const z = -k * span;
    P.box(P.under, -x - 1.8, x + 1.8, -DEEP, -2.8, z + 3, z - 3);
  }
}

const BUILDERS: Record<BridgeKind, (P: Parts, W: number, L: number, r: Rng, shape?: Pick<Crossing, 'gap' | 'angle'>) => void> = { suspension, cableStayed, arch: arches, causeway, truss, drawbridge };
/** each kind's lights in one of the palette's neons */
const NEON_OF: Record<BridgeKind, number> = { suspension: 0, cableStayed: 2, arch: 4, causeway: 1, truss: 3, drawbridge: 2 };

/**
 * The sky as the water sees it (World): the palette's sky picture (`tSkyA`) and, while the palette drifts, the next one's
 * (`tSkyB`, by `uSkyW`), as the sky plane draws them; and how strongly the water reflects it (`uWaterSky`, look.riverSky: 0 none).
 */
export interface WaterSky {
  tSkyA: { value: THREE.Texture | null };
  tSkyB: { value: THREE.Texture | null };
  uSkyW: { value: number };
  uWaterSky: { value: number };
}

/**
 * The water's shader: dark, lifting towards the haze at a glancing angle, rippling, reflecting the sky (Ed, 2026-12-15:
 * the sky plane's own picture, looked up where the rippled reflection points, mixed in by Fresnel), and mirroring the
 * scene where the wet-road reflection is drawn.
 */
function waterMaterial(
  wet: { tMirror: { value: THREE.Texture | null }; uMirrorView: { value: THREE.Matrix4 }; uWet: { value: number } },
  colors: { deep: THREE.Color; sky: THREE.Color },
  time: { value: number },
  sky: WaterSky,
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true });
  mat.onBeforeCompile = (shader) => {
    applyBend(shader);
    Object.assign(shader.uniforms, wet, sky, { uDeep: { value: colors.deep }, uSkyCol: { value: colors.sky }, uTime: time });
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform mat4 uMirrorView;\nvarying vec4 vWaterMirror;\nvarying vec3 vWaterWorld;\nvoid main() {')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 waterWorld = modelMatrix * vec4(transformed, 1.0);
        vWaterWorld = waterWorld.xyz;
        vWaterMirror = projectionMatrix * (uMirrorView * waterWorld);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform sampler2D tMirror;
        uniform float uWet;
        uniform vec3 uDeep;
        uniform vec3 uSkyCol;
        uniform float uTime;
        uniform sampler2D tSkyA;
        uniform sampler2D tSkyB;
        uniform float uSkyW;
        uniform float uWaterSky;
        varying vec4 vWaterMirror;
        varying vec3 vWaterWorld;
        float waterHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float waterNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), f.x), mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 toEye = normalize(cameraPosition - vWaterWorld);
          float graze = pow(1.0 - clamp(toEye.y, 0.0, 1.0), 4.0);
          vec2 p = vWaterWorld.xz;
          // Long low swells across the river, finer chop on top.
          vec2 ripple = vec2(waterNoise(p * vec2(0.05, 0.22) + vec2(uTime * 0.15, 0.0)), waterNoise(p * vec2(0.21, 0.07) - vec2(0.0, uTime * 0.2))) - 0.5;
          float chop = waterNoise(p * 0.6 + uTime * 0.4);
          vec3 col = mix(uDeep, uSkyCol, graze * 0.75 + chop * 0.05);
          if (uWaterSky > 0.0) {
            // The sky in the water: the view reflected off the rippled surface, followed out to the sky plane (World: 420 m
            // tall from 20 m below the road, 520 m ahead), and that point of its picture read; more of it at a glancing angle.
            vec3 n = normalize(vec3(ripple.x * 0.35, 1.0, ripple.y * 0.5 + (chop - 0.5) * 0.08));
            vec3 r = reflect(-toEye, n);
            float t = (-520.0 - vWaterWorld.z) / min(r.z, -0.02);
            float v = clamp((vWaterWorld.y + t * max(r.y, 0.0) + 20.0) / 420.0, 0.0, 1.0);
            vec2 suv = vec2(0.5, v);
            vec3 skyRefl = texture2D(tSkyA, suv).rgb;
            if (uSkyW > 0.0) skyRefl = mix(skyRefl, texture2D(tSkyB, suv).rgb, uSkyW);
            float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(n, toEye), 0.0, 1.0), 5.0);
            col = mix(col, skyRefl, clamp(uWaterSky * (0.06 + 0.9 * fres), 0.0, 1.0));
          }
          if (uWet > 0.0) {
            vec2 muv = vWaterMirror.xy / vWaterMirror.w * 0.5 + 0.5 + ripple * vec2(0.012, 0.03);
            vec3 refl = texture2D(tMirror, muv).rgb + texture2D(tMirror, muv + vec2(0.0, 0.012)).rgb + texture2D(tMirror, muv + vec2(0.0, 0.026)).rgb;
            col += refl / 3.0 * (0.35 + 0.55 * graze) * min(1.0, uWet);
          }
          diffuseColor.rgb = col;
        }`);
  };
  return mat;
}

export class Rivers {
  readonly group = new THREE.Group();
  /** The bridges built, by kind and width (`bridgeFor`): the crossing in view's and the next one's. */
  private bridges = new Map<string, THREE.Group>();
  private water: THREE.Mesh;
  private quays: THREE.Group;
  /** the far bank's quay, in the quays' group: moved out with a crossing longer than RIVER.length */
  private farQuay: THREE.Group;
  private beaconMat: THREE.MeshBasicMaterial;
  private mats: { steel: THREE.Material; asphalt: THREE.Material; paint: THREE.Material; light: Map<BridgeKind, THREE.Material> };
  private time = { value: 0 };
  /** how far the bridge in view is out of the mist (fadeFromMist in city.ts): 0 wholly in it, 1 wholly out */
  private bridgeFade = { value: 1 };
  private waterColors = { deep: new THREE.Color(), sky: new THREE.Color() };
  /**
   * What must stay out of the wet-road reflection (the world puts these on its NO_REFLECT layer): the water,
   * the quays and everything of the bridges below the road surface. The reflection mirrors the road plane,
   * so anything below it would be mirrored up over the road.
   */
  readonly noReflect: THREE.Object3D[] = [];
  /** Set on each bridge's underside as it is built (the world's NO_REFLECT layer). */
  private underLayer = -1;

  /**
   * @param roadHalfWidth half the corridor: the widest a bridge is ever built (the quays' bollards stand beyond it)
   */
  constructor(
    roadHalfWidth: number,
    tints: Tints,
    wet: { tMirror: { value: THREE.Texture | null }; uMirrorView: { value: THREE.Matrix4 }; uWet: { value: number } },
    roadTex?: THREE.Texture,
    sky: WaterSky = { tSkyA: { value: null }, tSkyB: { value: null }, uSkyW: { value: 0 }, uWaterSky: { value: 0 } },
  ) {
    const L = RIVER.length;
    const W = roadHalfWidth;
    const made = quietly(() => {
      const steel = new THREE.MeshStandardMaterial({ color: 0x2c2a35, roughness: 0.55, metalness: 0.65 });
      const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.2) });
      // The drawbridge's leaves carry the road: its colour, and lane paint.
      // The road's own asphalt (its texture, bumps, roughness and shade, world.ts), so the headlights and the street lights
      // light a leaf as they light the road, with no hard edge at the hinge (Ed, 2026-12-10). It was a smooth surface at
      // 0.45 of the road's shade, which still answered a beam far more brightly than the road. The texture is the road's
      // picture (shared, uploaded once), held still: the road's own scrolls with the ride.
      const tex = roadTex?.clone();
      tex?.repeat.set(1, 1);
      tex?.offset.set(0, 0);
      const asphalt = new THREE.MeshStandardMaterial({
        color: live.road.color.getHex(), map: tex ?? null, bumpMap: tex ?? null, bumpScale: 5, roughness: 0.62, metalness: 0.1,
      });
      tints.add(asphalt.color, live.road.color);
      const paint = new THREE.MeshBasicMaterial({ color: 0x8a8a92 });
      fadeFromMist(asphalt, this.bridgeFade);
      fadeFromMist(paint, this.bridgeFade);
      // Far off a bridge comes out of the mist as the towers do (city.ts), standing at its full height.
      fadeFromMist(steel, this.bridgeFade);
      fadeFromMist(beaconMat, this.bridgeFade);
      const light = new Map<BridgeKind, THREE.Material>();
      for (const kind of BRIDGE_KINDS) {
        const lightMat = new THREE.MeshBasicMaterial();
        fadeFromMist(lightMat, this.bridgeFade);
        tints.add(lightMat.color, live.neon[NEON_OF[kind]].color, 1.15);
        light.set(kind, lightMat);
      }

      // The water: a wide sheet between the quays, cut finely enough to follow the bend.
      tints.add(this.waterColors.deep, live.night.color, 0.55);
      tints.add(this.waterColors.sky, live.haze.color, 0.9);
      const waterGeo = new THREE.PlaneGeometry(QUAY_REACH * 2, L + 4, 56, 24);
      waterGeo.rotateX(-Math.PI / 2);
      waterGeo.translate(0, 0, -L / 2);
      const water = new THREE.Mesh(waterGeo, waterMaterial(wet, this.waterColors, this.time, sky));
      water.frustumCulled = false;
      water.name = 'water';
      water.visible = false;

      // The quays: a wall down to the water at each bank, a lit edge along the top, bollard lights along it. The wall
      // runs right across (the bridge, as wide as its road, crosses over it wherever the road is in the corridor).
      const bankParts = [new Parts(), new Parts()];
      const r = makeRng(7101);
      for (const z of [0, -L]) {
        const out = z === 0 ? 1 : -1;
        const P = bankParts[z === 0 ? 0 : 1];
        P.box(P.structure, -QUAY_REACH, QUAY_REACH, -RIVER.depth - DEEP, -0.08, z + out * 3, z);
        P.box(P.lights, -QUAY_REACH, QUAY_REACH, -0.6, -0.4, z - out * 0.05, z - out * 0.15);
        for (const s of [-1, 1]) {
          for (let x = W + 8; x < QUAY_REACH; x += range(r, 9, 15)) if (!chance(r, 0.15)) P.box(P.lights, s * x - 0.2, s * x + 0.2, 0, 1.1, z + out * 1.4, z + out * 1.0);
        }
      }
      const quays = new THREE.Group();
      const wall = new THREE.MeshStandardMaterial({ color: 0x24222b, roughness: 0.9 });
      const lamp = new THREE.MeshBasicMaterial();
      tints.add(lamp.color, live.sodium.color, 2.2);
      // (each bank its own pieces, the far one in a group of its own: it moves out with a longer crossing)
      const farQuay = new THREE.Group();
      for (const [list, name, mat] of [['structure', 'quay walls', wall], ['lights', 'quay lights', lamp]] as const) {
        for (const [i, to] of [[0, quays], [1, farQuay]] as const) {
          const src = bankParts[i][list];
          const mesh = new THREE.Mesh(merged(src)!, mat);
          mesh.name = name;
          mesh.frustumCulled = false;
          to.add(mesh);
        }
      }
      quays.add(farQuay);
      quays.visible = false;
      return { mats: { steel, asphalt, paint, light }, water, quays, farQuay, beaconMat };
    });
    this.noReflect.push(made.water, ...made.quays.children.filter((m) => m !== made.farQuay), ...made.farQuay.children);
    this.farQuay = made.farQuay;
    this.mats = made.mats;
    this.water = made.water;
    this.quays = made.quays;
    this.beaconMat = made.beaconMat;
    this.group.add(this.water, this.quays);
  }

  /** Stand-ins carrying every bridge material, so the warm-up compiles them before play (bridges are built in play). */
  warmUpSamples(stub: THREE.BufferGeometry): THREE.Object3D[] {
    const { steel, asphalt, paint, light } = this.mats;
    return [steel, asphalt, paint, this.beaconMat, ...light.values()].map((m) => new THREE.Mesh(stub, m));
  }

  /** The layer each bridge's underside goes on as it is built (the world's NO_REFLECT), set once by the world. */
  setUnderLayer(layer: number): void {
    this.underLayer = layer;
    for (const g of this.bridges.values()) for (const m of g.children) if (m.userData.under) m.layers.set(layer);
  }

  /**
   * The bridge of this kind and half-width (bridgeSpan), built the first time it is asked for. Only the two most
   * recently asked for are kept (the crossing in view and the next one), the others' geometry let go.
   */
  private bridgeFor(c: Crossing, W: number): THREE.Group {
    const kind = bridgeKind(c);
    // (a drawbridge sized to the speed is built for its own length, gap and angle)
    const L = c.end - c.start;
    const key = `${kind}|${W.toFixed(2)}|${L.toFixed(1)}|${c.gap?.toFixed(2) ?? ''}|${c.angle?.toFixed(3) ?? ''}`;
    let g = this.bridges.get(key);
    if (g) {
      // Most recently used last.
      this.bridges.delete(key);
      this.bridges.set(key, g);
      return g;
    }
    const { steel, asphalt, paint, light } = this.mats;
    g = quietly(() => {
      const P = new Parts();
      const r = makeRng(7001 + BRIDGE_KINDS.indexOf(kind) * 31);
      // (The drawbridge lays its own deck, open over the bascule.)
      if (kind !== 'drawbridge') deck(P, W, L, r);
      BUILDERS[kind](P, W, L, r, c);
      const group = new THREE.Group();
      for (const [list, mat] of [[P.structure, steel], [P.under, steel], [P.lights, light.get(kind)!], [P.beacons, this.beaconMat], [P.surface, asphalt], [P.paint, paint]] as const) {
        const geo = merged(list);
        if (!geo) continue;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `${kind} bridge ${list === P.structure ? 'structure' : list === P.under ? 'underside' : list === P.lights ? 'lights' : 'beacons'}`;
        if (list === P.under) {
          mesh.userData.under = true;
          if (this.underLayer >= 0) mesh.layers.set(this.underLayer);
        }
        // Moved and squashed as one piece; its bounds would be wrong as it rises out of the haze.
        mesh.frustumCulled = false;
        group.add(mesh);
      }
      return group;
    });
    g.visible = false;
    this.bridges.set(key, g);
    this.group.add(g);
    while (this.bridges.size > 2) {
      const [oldKey, old] = this.bridges.entries().next().value!;
      this.bridges.delete(oldKey);
      this.group.remove(old);
      for (const m of old.children) (m as THREE.Mesh).geometry.dispose();
    }
    return g;
  }

  /** The crossing in view (or the next one coming), if any. */
  static inView(dist: number, crossings: readonly Crossing[]): Crossing | null {
    for (const c of crossings) if (c.end + RIVER.bank + 60 > dist - 60 && c.start - dist < 700) return c;
    return null;
  }

  /**
   * Place the crossing in view, if any. `deckY` is the road's height at the crossing, `groundY` the
   * ground's, both relative to the bikes. Returns whether anything is drawn.
   */
  update(
    dist: number,
    crossings: readonly Crossing[],
    deckY: (D: number) => number,
    groundY: number,
    span: (c: Crossing) => { half: number; x: number },
  ): Crossing | null {
    const c = Rivers.inView(dist, crossings);
    for (const g of this.bridges.values()) g.visible = false;
    // The next crossing's bridge is built well before it comes into view (a crossing is planned from its stretch,
    // over a kilometre ahead), so building it never lands on a frame with it in view.
    const next = crossings.find((x) => x !== c && x.start > dist && x.start - dist < PREBUILD);
    if (next) this.bridgeFor(next, span(next).half);
    this.water.visible = this.quays.visible = !!c;
    if (!c) return null;
    const z = -(c.start - dist);
    const { half, x } = span(c);
    const bridge = this.bridgeFor(c, half);
    bridge.visible = true;
    // Comes out of the mist far off, standing at its full height, as the towers do (city.ts), so nothing pops in;
    // with cityLook.fade 0 it rises out of the haze as it used to.
    const ahead = c.start - dist;
    const old = cityLook.fade <= 0;
    const grow = old ? 1 - THREE.MathUtils.smoothstep(ahead, 400, 520) : 1;
    this.bridgeFade.value = old ? 1 : 1 - THREE.MathUtils.smoothstep(ahead, BRIDGE_MIST - Math.max(1, cityLook.fade), BRIDGE_MIST);
    bridge.position.set(x, deckY(c.start + 1), z);
    bridge.scale.set(1, Math.max(0.001, grow), 1);
    const waterY = groundY - RIVER.depth;
    this.water.position.set(0, waterY, z);
    // (a longer crossing: the water stretched bank to bank, the far quay moved out to its bank)
    const long = c.end - c.start;
    this.water.scale.z = (long + 4) / (RIVER.length + 4);
    this.water.position.z = z - 2 * (this.water.scale.z - 1);
    this.quays.position.set(0, groundY, z);
    this.farQuay.position.z = -(long - RIVER.length);
    this.time.value = performance.now() / 1000;
    const blink = 0.35 + 0.65 * Math.max(0, Math.sin(performance.now() * 0.003));
    this.beaconMat.color.setRGB(3 * blink, 0.25 * blink, 0.2 * blink);
    return c;
  }
}
