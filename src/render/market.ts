/**
 * Markets, drawn (tuning.marketEvery; Ed, 2026-12-10, question 597: "an actual market ... continuing into the side
 * scenery, lit with little colourful lights"; no people; "make a few different market obstacles and rotate them so it
 * has a more irregular look. And it's a cyberpunk market"). Original designs, in the game's own style.
 *
 *  - The stalls (`marketStallModel`): eight designs, one model each, mixed through the blocks by each stall's own dice:
 *    a produce stall under a striped awning, a noodle and street-food counter with steaming pots and a glowing menu, a
 *    salvaged-tech stall of screens and cables, a rack of chrome cyber-limbs, a tarp and corrugated sheet over scaffold,
 *    crates stacked with LED strips, a stall hung with paper lanterns and cheap neon tubes, and a pair of vending
 *    machines. Holographic price tags float over most (the accent: the 2's colour in the palette, drifting with it). Every
 *    one stands within about 2.25 m square at ride height, so turned or set a little off its lane's centre it stays in its
 *    lane (coneColumns.ts turns and shifts them, drawing only). Drawn in batches, a batch per design per market.
 *  - The rest (`MarketScenery`): stalls along both pavements, facing the road, from a little before the market to a little
 *    past it, and over the road strings of small coloured bulbs and a mess of cables, on poles at its edges. Built once for
 *    each market when it comes into view, one mesh per material, and let go when it has gone.
 *
 * Everything is in the obstacles' own materials (no new shader program; their palette drift recolours it as it does any
 * obstacle). Low in triangles: boxes, and few spheres.
 */
import * as THREE from 'three';
import { quietly } from './colors';
import type { Market, Obstacle } from '../sim/sim';
import { rand } from '../sim/rng';
import { variantModel, type Variant } from './obstacleCatalogue';
import { BOX, Kit, LIGHT_KINDS, type Model, type Slot } from './obstacleModels';
import { LX } from './obstacleKit';

type Colour = number | THREE.Color;
type V3 = [number, number, number];

/** Awning and tarp colours, and the cream between stripes. */
const AWNINGS = [0xb8262a, 0x1e8a86, 0xe0a81e, 0x6a2a8a, 0x2a7a3a, 0x2a4a9a];
const CREAM = 0xe8e2d4;
const WOOD = [0x8a5a2a, 0x7a4a22, 0x9a6a3a];
const STEEL = 0x5a5e66;
const DARK = 0x1e1e22;
/** Produce and goods in heaps: oranges, apples, limes, lemons, aubergines, peppers. */
const GOODS = [0xe07a1a, 0xb8261c, 0x6aa82a, 0xe8c82a, 0x4a2a5a, 0xd8341a];
/** The little lights' colours (bulbs, LED strips, neon), bright enough for the bloom. */
export const BULBS = [
  new THREE.Color(2.4, 0.35, 0.3), new THREE.Color(0.35, 2.2, 0.5), new THREE.Color(0.4, 0.6, 2.6),
  new THREE.Color(2.3, 1.9, 0.35), new THREE.Color(2.2, 0.4, 1.9), new THREE.Color(0.4, 2.0, 2.2),
];
const NEON = [new THREE.Color(2.6, 0.3, 1.6), new THREE.Color(0.3, 2.2, 2.6), new THREE.Color(2.4, 1.2, 0.2)];
const SCREEN = [new THREE.Color(0.3, 1.6, 2.0), new THREE.Color(0.4, 2.0, 0.7), new THREE.Color(1.8, 0.5, 2.0)];
const STEAM = new THREE.Color(0.32, 0.34, 0.38);
/** a menu panel's glow: warm, and dimmer than a neon tube (it is broad) */
const MENU = new THREE.Color(1.3, 0.75, 0.25);

/** A box, as the kit's, short. */
function box(k: Kit, slot: Slot, colour: Colour, at: V3, size: V3, rot: V3 = [0, 0, 0]): void {
  k.box(slot, colour, at, size, rot);
}

/** A row of small bulbs from `a` to `b`, `n` of them, in turn colours from `shift`. */
function bulbs(k: Kit, a: V3, b: V3, n: number, shift: number, size = 0.07): void {
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    k.put('glow', BULBS[(i + shift) % BULBS.length], BOX, [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], [size, size, size]);
  }
}

/** A holographic price tag floating at `at` (the accent: the 2's colour, drifting with the palette). */
function tag(k: Kit, at: V3, w = 0.3): void {
  box(k, 'accent', 0xffffff, at, [w, w * 0.45, 0.02]);
}

/** Four posts at the corners of `w` by `len`, `h` tall. */
function posts(k: Kit, w: number, len: number, h: number, colour: Colour = STEEL): void {
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-len / 2 + 0.05, len / 2 - 0.05]) box(k, 'metal', colour, [x, h / 2, z], [0.06, h, 0.06]);
}

/** A counter across the stall, its front skirt toward the road (+z), `h` high. */
function counter(k: Kit, w: number, len: number, h: number, top: Colour, skirt: Colour): void {
  box(k, 'paint', top, [0, h, 0], [w, 0.08, len * 0.9]);
  box(k, 'paint', skirt, [0, h / 2, len * 0.43], [w * 0.98, h, 0.05]);
  box(k, 'paint', skirt, [0, h / 2, -len * 0.43], [w * 0.98, h, 0.05]);
}

/** A corrugated sheet `w` by `len` at height `h`, tilted down toward +z by `tilt`. */
function corrugated(k: Kit, w: number, len: number, h: number, tilt: number, colour: Colour): void {
  const ribs = 6;
  for (let i = 0; i < ribs; i++) box(k, 'metal', colour, [-w / 2 + (i + 0.5) * (w / ribs), h + (i % 2) * 0.03, 0], [w / ribs + 0.01, 0.04, len], [tilt, 0, 0]);
}

const W = 1.8;
const LEN = 1.8;

/** The eight designs. Each builds within W by LEN at ride height (to about 1.3 units up); awnings may reach a little over. */
const DESIGNS: { id: string; name: string; build: (k: Kit, r: () => number) => { top: number; debris: number } }[] = [
  {
    id: 'produce', name: 'produce stall under a striped awning',
    build(k, r) {
      const stripe = AWNINGS[Math.floor(r() * AWNINGS.length) % AWNINGS.length];
      posts(k, W, LEN, 2.1);
      counter(k, W, LEN, 0.85, WOOD[0], stripe);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
        const x = -W / 2 + (i + 0.5) * (W / 3);
        const z = (j - 0.5) * LEN * 0.42;
        box(k, 'paint', WOOD[(i + j) % WOOD.length], [x, 0.96, z], [W / 3 - 0.08, 0.16, LEN * 0.38]);
        box(k, 'paint', GOODS[(i * 2 + j) % GOODS.length], [x, 1.08, z], [W / 3 - 0.16, 0.12, LEN * 0.3], [0, 0.2, 0]);
      }
      for (let i = 0; i < 5; i++) box(k, 'paint', i % 2 ? CREAM : stripe, [-W / 2 + (i + 0.5) * (W / 5), 2.1, 0.1], [W / 5 + 0.01, 0.05, LEN + 0.4], [0.18, 0, 0]);
      bulbs(k, [-W / 2, 1.82, LEN / 2 + 0.25], [W / 2, 1.82, LEN / 2 + 0.25], 6, 0);
      tag(k, [0.4, 1.45, LEN / 2]);
      return { top: 2.2, debris: stripe };
    },
  },
  {
    id: 'noodles', name: 'noodle and street-food counter',
    build(k) {
      posts(k, W, LEN, 2.0, DARK);
      counter(k, W, LEN, 0.95, 0x3a3a40, 0x9a2a2a);
      for (const x of [-0.5, 0.05, 0.55]) {
        k.cyl('metal', 0x8a8e96, [x, 1.12, 0], 0.18, 0.28, 'y', 8);
        // steam rising from the pots: faint, pale columns of light
        k.put('glow', STEAM, BOX, [x, 1.6, 0], [0.16, 0.7, 0.16]);
      }
      // the glowing menu panel over the counter, and its sign
      box(k, 'glow', MENU, [0, 1.95, LEN / 2 - 0.1], [W * 0.8, 0.32, 0.04]);
      box(k, 'glow', NEON[0], [0, 2.22, LEN / 2 - 0.1], [W * 0.5, 0.12, 0.04]);
      corrugated(k, W + 0.2, LEN + 0.3, 2.35, 0.12, 0x6a5a4a);
      k.sphere('glow', LX.lantern, [-W / 2 + 0.2, 1.7, LEN / 2 + 0.1], [0.2, 0.26, 0.2]);
      k.sphere('glow', LX.lantern, [W / 2 - 0.2, 1.7, LEN / 2 + 0.1], [0.2, 0.26, 0.2]);
      tag(k, [-0.5, 1.4, LEN / 2]);
      return { top: 2.4, debris: 0x9a2a2a };
    },
  },
  {
    id: 'tech', name: 'salvaged tech: screens and cables',
    build(k, r) {
      box(k, 'paint', 0x3a3e46, [0, 0.8, 0], [W, 0.08, LEN * 0.85]);
      for (const x of [-W / 2 + 0.1, W / 2 - 0.1]) box(k, 'metal', STEEL, [x, 0.4, 0], [0.08, 0.8, LEN * 0.8]);
      box(k, 'paint', DARK, [0, 0.4, LEN * 0.4], [W * 0.95, 0.75, 0.04]);
      // screens stacked on the table, lit in turn colours, their backs dark
      for (let i = 0; i < 4; i++) {
        const x = -0.6 + (i % 2) * 0.55 + (i > 1 ? 0.3 : 0);
        const y = 1.05 + (i > 1 ? 0.42 : 0);
        box(k, 'metal', DARK, [x, y, -0.05], [0.5, 0.36, 0.22]);
        box(k, 'glow', SCREEN[i % SCREEN.length], [x, y, 0.07], [0.42, 0.28, 0.02]);
      }
      // salvaged parts in crates, and cables spilling off the table
      box(k, 'paint', WOOD[1], [0.55, 0.95, 0.35], [0.45, 0.22, 0.4]);
      box(k, 'metal', 0x7a7e86, [0.55, 1.1, 0.35], [0.35, 0.1, 0.3], [0, 0.4, 0]);
      for (let i = 0; i < 3; i++) k.cable([-0.6 + i * 0.4, 0.85, LEN / 2 - 0.1], [-0.4 + i * 0.5, 0.1, LEN / 2 + 0.1 + r() * 0.1], 0.1, 0.02, i % 2 ? 0x1a1a1c : 0x2a3a6a);
      k.cable([W / 2 - 0.1, 0.85, 0], [W / 2 - 0.1, 2.0, 0], 0, 0.02);
      box(k, 'glow', NEON[1], [W / 2 - 0.1, 2.0, 0], [0.06, 0.06, 0.06]);
      tag(k, [0.2, 1.75, LEN / 2 - 0.2]);
      return { top: 2.0, debris: 0x3a3e46 };
    },
  },
  {
    id: 'limbs', name: 'chrome cyber-limbs on racks',
    build(k) {
      // the rack: two frames and a bar across the top
      for (const z of [-0.5, 0.5]) {
        for (const x of [-W / 2 + 0.08, W / 2 - 0.08]) box(k, 'metal', STEEL, [x, 1.0, z], [0.06, 2.0, 0.06]);
        box(k, 'metal', STEEL, [0, 1.95, z], [W, 0.06, 0.06]);
      }
      box(k, 'paint', DARK, [0, 0.35, 0], [W, 0.7, LEN * 0.8]);
      // chrome arms and legs hanging from the bars, a hand or a foot at the end
      for (let i = 0; i < 5; i++) {
        const x = -W / 2 + 0.25 + i * 0.33;
        for (const z of [-0.5, 0.5]) {
          const leg = (i + (z > 0 ? 1 : 0)) % 2 === 0;
          const len = leg ? 0.9 : 0.7;
          box(k, 'metal', 0xc8ccd4, [x, 1.92 - len / 2, z], [0.09, len, 0.09], [0, 0, (i % 3 - 1) * 0.08]);
          box(k, 'metal', 0xd8dce4, [x, 1.92 - len - 0.07, z + (leg ? 0.06 : 0)], [0.12, 0.1, leg ? 0.22 : 0.12]);
        }
      }
      box(k, 'glow', NEON[1], [0, 0.72, LEN * 0.41], [W * 0.9, 0.04, 0.03]);
      tag(k, [0, 2.2, 0]);
      return { top: 2.3, debris: 0xc8ccd4 };
    },
  },
  {
    id: 'tarp', name: 'tarp and corrugated sheet over scaffold',
    build(k, r) {
      const tarp = AWNINGS[Math.floor(r() * AWNINGS.length) % AWNINGS.length];
      posts(k, W, LEN, 2.2, 0x6a6e76);
      for (const y of [0.6, 1.4]) box(k, 'metal', 0x6a6e76, [0, y, -LEN / 2 + 0.05], [W, 0.05, 0.05]);
      corrugated(k, W + 0.3, LEN + 0.3, 2.25, -0.1, 0x8a7a5a);
      // a tarp hung down one side and the back, sagging
      box(k, 'paint', tarp, [-W / 2 + 0.03, 1.3, 0], [0.03, 1.5, LEN * 0.95], [0, 0, 0.05]);
      box(k, 'paint', tarp, [0, 1.5, -LEN / 2 + 0.03], [W * 0.95, 1.2, 0.03]);
      // goods under it: crates and a drum
      for (let i = 0; i < 3; i++) box(k, 'paint', WOOD[i % WOOD.length], [-0.45 + i * 0.45, 0.3 + (i % 2) * 0.25, 0.1 - (i % 2) * 0.3], [0.5, 0.5, 0.5], [0, (r() - 0.5) * 0.5, 0]);
      k.cyl('paint', 0x2a5a8a, [0.55, 0.45, 0.45], 0.25, 0.9, 'y', 8);
      bulbs(k, [-W / 2, 2.05, LEN / 2 + 0.15], [W / 2, 2.15, LEN / 2 + 0.15], 5, 2);
      tag(k, [0.2, 1.25, LEN / 2]);
      return { top: 2.4, debris: tarp };
    },
  },
  {
    id: 'crates', name: 'crates stacked with LED strips',
    build(k) {
      const stacks: [number, number, number][] = [[-0.5, -0.4, 3], [0.45, -0.35, 2], [-0.4, 0.45, 2], [0.5, 0.5, 1]];
      for (const [x, z, n] of stacks) {
        for (let i = 0; i < n; i++) {
          const y = 0.27 + i * 0.52;
          box(k, 'paint', WOOD[(i + n) % WOOD.length], [x, y, z], [0.78, 0.5, 0.78], [0, (i % 2) * 0.12, 0]);
          // an LED strip round each crate's top edge, its colour by its place
          k.put('glow', BULBS[(i * 2 + n) % BULBS.length], BOX, [x, y + 0.26, z + 0.4], [0.78, 0.03, 0.03]);
        }
      }
      tag(k, [0, 1.85, 0]);
      return { top: 1.9, debris: WOOD[0] };
    },
  },
  {
    id: 'neon', name: 'paper lanterns and cheap neon tubes',
    build(k) {
      posts(k, W, LEN, 2.1, DARK);
      counter(k, W, LEN, 0.9, 0x5a2a2a, 0x2a2a30);
      // goods on the counter: boxes of trinkets
      for (let i = 0; i < 4; i++) box(k, 'paint', GOODS[(i + 2) % GOODS.length], [-0.6 + i * 0.4, 1.0, 0], [0.3, 0.12, 0.5]);
      // neon tubes on the frame, in two colours, and paper lanterns hung along the front
      box(k, 'glow', NEON[0], [0, 2.05, LEN / 2 - 0.05], [W - 0.1, 0.05, 0.05]);
      box(k, 'glow', NEON[1], [-W / 2 + 0.05, 1.5, LEN / 2 - 0.05], [0.05, 1.0, 0.05]);
      box(k, 'glow', NEON[1], [W / 2 - 0.05, 1.5, LEN / 2 - 0.05], [0.05, 1.0, 0.05]);
      for (let i = 0; i < 3; i++) k.sphere('glow', i === 1 ? LX.festoon : LX.lantern, [-0.55 + i * 0.55, 1.65, LEN / 2 + 0.05], [0.24, 0.3, 0.24]);
      box(k, 'paint', 0x2a2a30, [0, 2.12, 0], [W + 0.1, 0.05, LEN + 0.1]);
      tag(k, [-0.45, 1.3, LEN / 2]);
      return { top: 2.2, debris: 0x5a2a2a };
    },
  },
  {
    id: 'vending', name: 'a pair of vending machines',
    build(k) {
      for (const [x, c] of [[-0.45, 0], [0.45, 1]] as const) {
        box(k, 'paint', c ? 0x1a3a6a : 0x7a1a2a, [x, 0.95, 0], [0.82, 1.9, 0.75]);
        box(k, 'glow', SCREEN[c], [x - 0.08, 1.2, 0.38], [0.5, 1.0, 0.02]);
        for (let i = 0; i < 4; i++) box(k, 'glow', BULBS[(i + c * 2) % BULBS.length], [x + 0.28, 1.5 - i * 0.18, 0.38], [0.08, 0.06, 0.02]);
        box(k, 'paint', DARK, [x, 0.35, 0.38], [0.6, 0.18, 0.03]);
      }
      tag(k, [0, 2.1, 0.2], 0.4);
      return { top: 2.1, debris: 0x7a1a2a };
    },
  },
];

/** Each design as a catalogue variant (never picked by the catalogue: no classes), one build. */
const VARIANTS: Variant[] = DESIGNS.map((d) => ({
  id: `market-${d.id}`, name: d.name, classes: [], lanes: 1, weight: 0, builds: 1,
  build(k, _box, _b, rng) {
    const built = d.build(k, () => rand(rng));
    return { top: built.top, debris: built.debris, light: LX.festoon, lightPower: 14 };
  },
}));

/** How many stall designs there are. */
export const MARKET_DESIGNS = DESIGNS.length;

/** Which design a market's stall is, by its own dice (its market, lane and row). */
export function marketDesign(o: Pick<Obstacle, 'cone' | 'lane'>): number {
  const c = o.cone!;
  let h = (Math.imul(Math.abs(c.col) + 11, 0x9e3779b1) ^ Math.imul(c.k + 3, 0x85ebca77) ^ Math.imul(c.i + 5, 0xc2b2ae3d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return (h >>> 7) % DESIGNS.length;
}

/** The model a market's stall wears. */
export function marketStallModel(o: Pick<Obstacle, 'cone' | 'lane'>): Model {
  return variantModel(VARIANTS[marketDesign(o)], 0, 'skip', 0);
}

/** A point `u` (0 to 1) along a cable from `a` to `b` sagging `sag` in the middle. */
function along(a: V3, b: V3, sag: number, u: number): V3 {
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u];
}

/** A cable from `a` to `b` sagging `sag`, as the kit draws one, in `pieces` straight lengths. */
function slung(k: Kit, a: V3, b: V3, sag: number, pieces: number, thick: number, colour: Colour): void {
  for (let i = 0; i < pieces; i++) k.cable(along(a, b, sag, i / pieces), along(a, b, sag, (i + 1) / pieces), 0, thick, colour);
}

/** A string of bulbs from `a` to `b` sagging `sag`, a bulb every `step` metres, in turn colours from `shift`, on its cable. */
function lightString(k: Kit, a: V3, b: V3, sag: number, step: number, shift: number): void {
  const n = Math.max(2, Math.round(Math.abs(b[0] - a[0]) / step));
  slung(k, a, b, sag, Math.max(1, Math.round(n / 4)), 0.012, 0x0e0e10);
  for (let i = 1; i < n; i++) {
    const p = along(a, b, sag, i / n);
    k.put('glow', BULBS[(i + shift) % BULBS.length], BOX, [p[0], p[1] - 0.12, p[2]], [0.1, 0.12, 0.1]);
  }
}

/**
 * A lit cable from `a` to `b` sagging `sag` (Ed, 2026-12-10: "make the cables have light going along them"): its length
 * in short glowing pieces, each a running light (LIGHT_KINDS.running) as far along the cable as it is, so pulses of light
 * travel along it.
 */
function litCable(k: Kit, a: V3, b: V3, sag: number, colour: THREE.Color, step = 0.7): void {
  const n = Math.max(2, Math.round(Math.abs(b[0] - a[0]) / step));
  for (let i = 0; i < n; i++) {
    const p = along(a, b, sag, (i + 0.5) / n);
    const q = along(a, b, sag, (i + 1) / n);
    const len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * 2;
    const tilt = Math.atan2(q[1] - p[1], q[0] - p[0]);
    k.put('glow', colour, BOX, p, [len, 0.035, 0.035], [0, 0, tilt], LIGHT_KINDS.running + Math.min(0.999, i / n));
  }
}

/** How far each stall along a pavement stands out from the road's edge, metres, and how far apart they are. */
export const SIDE_OUT = 2.6;
export const SIDE_PITCH = 4.2;
/** How far the cables and lights run out sideways past each edge of the road, metres (out of shot: Ed, 2026-12-10). */
export const SIDE_REACH = 55;

/**
 * The market's surroundings, for one market: stalls along both pavements (taller and shorter by their dice), and over
 * the road strings of lights, plain cables and lit ones with light running along them, on poles, reaching sideways past
 * both pavements until out of shot (Ed: "Cables and lights should continue sideways until out of shot"), in metres about
 * the market's start (x across from the road's centre; z along, -z ahead).
 */
function sceneryKit(m: Market, laneWidth: number): Kit {
  const k = new Kit(m.id * 7919 + 13);
  let seed = (m.id * 2654435761) >>> 0;
  const r = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 2 ** 32);
  const half = ((m.right - m.left + 1) * laneWidth) / 2;
  const length = m.to - m.from;
  // Stalls along both pavements, facing the road, turned and set a little apart at random, from three-quarters to half
  // as tall again as built.
  for (const side of [-1, 1]) {
    for (let z = -12; z <= length + 12; z += SIDE_PITCH * (0.8 + r() * 0.5)) {
      const design = DESIGNS[Math.floor(r() * DESIGNS.length) % DESIGNS.length];
      const tall = 0.75 + r() * 0.75;
      k.frame([side * (half + SIDE_OUT + r() * 0.6), 0, -z], [0, side * (Math.PI / 2) + (r() - 0.5) * 0.4, 0], 1.25, () =>
        k.stretch([1, tall, 1], () => design.build(k, r)));
    }
  }
  // Over the road and out past both pavements: poles every 14 to 20 m across, and between each pair a string of bulbs,
  // a cable or two, and now and then a lit cable, sagging their own ways.
  const edge = half + SIDE_OUT + 0.75;
  const xs: number[] = [];
  for (let x = edge; x < edge + SIDE_REACH; x += 14 + r() * 6) xs.push(x);
  const poles = [...xs.map((x) => -x).reverse(), ...xs];
  let i = 0;
  for (let z = -6; z <= length + 6; z += 7 + r() * 5, i++) {
    const h = poles.map(() => 5.2 + r() * 1.2);
    poles.forEach((x, p) => k.box('metal', 0x2e2e32, [x, h[p] / 2, -z], [0.12, h[p], 0.12]));
    for (let p = 0; p + 1 < poles.length; p++) {
      const a: V3 = [poles[p], h[p], -z];
      const b: V3 = [poles[p + 1], h[p + 1], -z];
      const span = b[0] - a[0];
      const over = a[0] < 0 && b[0] > 0;
      // (finer bulbs over the road, where you see them close; coarser out to the sides)
      lightString(k, a, b, 0.5 + span * 0.03 + r() * 0.3, over ? 0.6 : 1.1, i + p);
      for (let c = 0; c < (over ? 2 : 1); c++) {
        const dz = (r() - 0.5) * 5;
        slung(k, [a[0], a[1] - 0.3 - r() * 0.6, a[2]], [b[0], b[1] - 0.3 - r() * 0.6, b[2] - dz], 0.6 + span * 0.04 + r(), 3, 0.02 + r() * 0.02, c % 2 ? 0x101012 : 0x1a1a24);
      }
      if (over || r() < 0.5) litCable(k, [a[0], a[1] - 0.2, a[2]], [b[0], b[1] - 0.2, b[2]], 0.4 + span * 0.04, NEON[(i + p) % NEON.length], over ? 0.6 : 1.0);
    }
  }
  return k;
}

const SLOTS: readonly Slot[] = ['paint', 'metal', 'glow', 'accent', 'sign', 'decal'];

export class MarketScenery {
  private group: THREE.Group | null = null;
  private id = 0;
  private meshes: THREE.Mesh[] = [];

  /**
   * @param parent the obstacles' group (drawn in the scene and the reflection)
   * @param material the obstacles' material for a slot (the accent: the 2's)
   * @param mark marks the group for the near fade
   */
  constructor(
    private parent: THREE.Object3D,
    private material: (slot: Slot) => THREE.Material,
    private mark: (o: THREE.Object3D) => void,
  ) {}

  /**
   * This frame's market (or none): built when it first comes within `ahead` metres, placed at its start (`place` gives
   * where a thing at its middle lane is drawn), let go once it has gone.
   */
  update(m: Market | null, dist: number, place: (o: Obstacle) => { x: number; y: number; hidden?: boolean }, laneWidth: number, ahead = 420): void {
    if (!m || m.id !== this.id) this.free();
    if (!m || m.from - dist > ahead || m.to + 40 < dist - 60) return;
    if (!this.group) this.build(m, laneWidth);
    const at = place({ lane: (m.left + m.right) / 2, d: m.from } as Obstacle);
    this.group!.position.set(at.x, at.y, -(m.from - dist));
    this.group!.visible = !at.hidden;
  }

  /** How many triangles the surroundings built now draw (for checks), or 0. */
  get triangles(): number {
    let n = 0;
    for (const mesh of this.meshes) n += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3;
    return n;
  }

  private build(m: Market, laneWidth: number): void {
    // (made quietly, as every obstacle model is: no Math.random drawn for its geometries' ids)
    const geo = quietly(() => sceneryKit(m, laneWidth).build());
    const group = new THREE.Group();
    for (const slot of SLOTS) {
      const g = geo.geos[slot];
      if (!g) continue;
      const mesh = new THREE.Mesh(g, this.material(slot));
      // (it reaches the whole length of the market: never culled by its box)
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      group.add(mesh);
    }
    this.mark(group);
    this.parent.add(group);
    this.group = group;
    this.id = m.id;
  }

  private free(): void {
    if (!this.group) return;
    for (const mesh of this.meshes) mesh.geometry.dispose();
    this.meshes = [];
    this.parent.remove(this.group);
    this.group = null;
    this.id = 0;
  }
}
