/**
 * What blocks a lane reads as blocked (Ed, 2026-12-08, question 490: he crashed into a 97 harvester that looked as if a
 * bike could ride between its tracks; relaxed 2026-12-10: "The standing mechs I have seen look like their feet are
 * blocks", "Can we relax this rule to a degree and do a redesign pass?", "I think all obstacles can relax on this
 * rule"). For every kind in the obstacle catalogue, every build and turn and a few variations, the colossi at three
 * heights and the huge ladder's things: rays cast along the road from behind through each lane the piece blocks, from
 * the road to a rider's head, across the lane, anywhere along its hit-box (src/render/laneReads.ts, `laneReads`): no
 * clear opening wider than 0.6 m drawn, and at least half the lane covered (`LANE_READS_BLOCKED`, one constant to tune).
 * Daylight between legs, under a chassis or round feet is what such things look like, within that.
 *
 * And a titan arch's passage is the opposite: its middle lane is clear all the way through, up to well over a bike.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boxOf, CATALOGUE, catalogueModel, diagonalBoxes, variantModel, type Variant } from '../src/render/obstacleCatalogue';
import { COLUMN } from '../src/render/obstacleKit';
import { laneReads, readsBlocked } from '../src/render/laneReads';
import type { Model } from '../src/render/obstacleModels';
import { ARCH_CLEAR } from '../src/render/bigMachines';
import type { SizeClass } from '../src/sim/sizeClasses';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const mergeAll = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts.map((g) => g.toNonIndexed()))!;

const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const caster = new THREE.Raycaster();
const meshesOf = (m: Model): THREE.Mesh[] => Object.values(m.geos).filter((g): g is THREE.BufferGeometry => !!g).map((g) => new THREE.Mesh(g, material));

/** The first thing met by a ray, or null. */
function first(meshes: THREE.Mesh[], from: THREE.Vector3, dir: THREE.Vector3): THREE.Intersection | null {
  caster.set(from, dir);
  caster.far = 1000;
  return caster.intersectObjects(meshes, false)[0] ?? null;
}

const halfOf = (cls: SizeClass): number => (cls === 'huge' ? 3 : boxOf(cls).L);

/** The lanes of a model that do not read as blocked, as messages (`skip`: a lane open by design, a passage). */
function unblocked(m: Model, lanes: number, half: number, label: string, boxes: number[] = [], skip = -1): string[] {
  const out: string[] = [];
  laneReads(m, lanes, half, COLUMN, boxes).forEach((r, lane) => {
    const why = readsBlocked(r);
    if (why && lane !== skip) out.push(`${label}: lane ${lane} shows ${why}`);
  });
  return out;
}

describe('what blocks a lane reads as blocked from the rider\'s seat', () => {
  const solid = CATALOGUE.filter((v) => !v.arch);
  const failures: string[] = [];
  // (a giant mech's open middle is open in the rules, as an arch's passage: RULES.md, *Giant mechs*)
  const passage = (v: Variant): number => (v.id === 'giant-mech-3' ? 1 : v.id === 'giant-mech-5' ? 2 : -1);
  const check = (v: Variant, variation: number) => {
    const cls = v.classes[v.classes.length - 1];
    for (let b = 0; b < v.builds * (v.angles ?? 1); b++) {
      const boxes = v.diagonal ? diagonalBoxes(boxOf(cls as Exclude<SizeClass, 'huge'>), v.lanes, b & 1 ? 1 : -1)! : [];
      failures.push(...unblocked(variantModel(v, b, cls, variation), v.lanes, halfOf(cls), `${v.id} build ${b} variation ${variation} (${cls})`, boxes, passage(v)));
    }
  };

  it('for every catalogue kind, build and turn, in three variations', () => {
    for (const v of solid) for (const variation of [0, 1, 77]) check(v, variation);
    // Each class a kind stands for (a kind of two classes is built to each one's box).
    for (const v of solid.filter((x) => x.classes.length > 1)) failures.push(...unblocked(variantModel(v, 0, v.classes[0], 0), v.lanes, halfOf(v.classes[0]), `${v.id} as ${v.classes[0]}`, [], passage(v)));
    // The huge band's colossi at the bottom of the band, at a million and at the ceiling (they grow taller decade by decade).
    for (const v of solid.filter((x) => x.classes.includes('colossus'))) for (const tier of [0, 4, 13]) {
      for (let b = 0; b < v.builds; b++) failures.push(...unblocked(variantModel(v, b, 'colossus', 3, tier), v.lanes, halfOf('colossus'), `${v.id} build ${b} as a colossus at tier ${tier}`, [], passage(v)));
    }
    expect(failures).toEqual([]);
  }, 120000);

  it('the measure tells a way through from a way blocked: a deck on two legs at the lane\'s edges, on two close together, a cone', () => {
    const at = (w: number, h: number, d: number, x: number, y: number, z = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const model = (...parts: THREE.BufferGeometry[]): Model => ({ geos: { paint: mergeAll(parts) } }) as unknown as Model;
    const deck = at(2.2, 0.4, 3, 0, 3);
    // Legs 0.2 wide at the lane's edges: a way through 1.6 wide under the deck.
    const wide = laneReads(model(deck, at(0.2, 3, 0.4, -0.9, 1.5), at(0.2, 3, 0.4, 0.9, 1.5)), 1, 4, COLUMN)[0];
    expect(readsBlocked(wide)).toMatch(/opening/);
    // Legs 0.6 wide either side of the middle, one ahead of the other: 0.2 between them, 0.2 at each edge.
    const close = laneReads(model(deck, at(0.6, 3, 0.4, -0.4, 1.5, -1), at(0.6, 3, 0.4, 0.4, 1.5, 1)), 1, 4, COLUMN)[0];
    expect(readsBlocked(close)).toBeNull();
    // A cone alone in the lane: nothing over the road beside it, so no opening, and all it spans is met.
    expect(readsBlocked(laneReads(model(at(0.4, 0.7, 0.4, 0, 0.35)), 1, 4, COLUMN)[0])).toBeNull();
    // Something beyond the far end of its box does not close the lane.
    expect(readsBlocked(laneReads(model(deck, at(2.0, 3, 0.4, 0, 1.5, -9)), 1, 4, COLUMN)[0])).toMatch(/opening/);
  });

  it('for the huge ladder: the pillar, the freight pods, the crane, the billboard, the rocket and the spires', () => {
    const bad: string[] = [];
    for (const level of [67, 71, 73, 79, 83, 89, 97, 211, 1009, 100003, 999999937]) {
      for (const id of [3, 40]) bad.push(...unblocked(catalogueModel(level, id, 1), 1, 3, `${level} (id ${id})`));
    }
    expect(bad).toEqual([]);
  });
});

describe('a titan arch\'s passage is clear', () => {
  const arches = CATALOGUE.filter((v) => v.arch);

  it('there are arches, each three lanes wide', () => {
    // (the straddle crane alone since Ed's workshop notes of 2026-12-12 took the gatehouse crawler and the bridge-layer)
    expect(arches.length).toBeGreaterThanOrEqual(1);
    for (const v of arches) expect(v.lanes).toBe(3);
  });

  it('nothing in the middle lane, a bike\'s width either side of its centre, from the road to well over a bike and the camera', () => {
    for (const v of arches) for (let b = 0; b < v.builds; b++) {
      const meshes = meshesOf(variantModel(v, b, 'titan', b * 5));
      let met = 0;
      for (let dx = -0.7; dx <= 0.7001; dx += 0.1) for (let y = 0.1; y <= ARCH_CLEAR - 0.3; y += 0.1) {
        if (first(meshes, new THREE.Vector3(COLUMN + dx, y, 80), new THREE.Vector3(0, 0, -1))) met++;
      }
      expect(met, `${v.id} build ${b}`).toBe(0);
    }
  });

  it('its outer lanes read as blocked, as every blocked lane does', () => {
    for (const v of arches) expect(unblocked(variantModel(v, 0, 'titan', 0), 3, boxOf('titan').L, v.id, [], 1), v.id).toEqual([]);
  });

  it('the passage is high: 6 m or more drawn (a bike is about 1.5 m, the camera rides 2 to 4 m up)', () => {
    expect(ARCH_CLEAR * 1.25 * 1.3).toBeGreaterThanOrEqual(6);
  });
});
