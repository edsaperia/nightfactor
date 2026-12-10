/**
 * What blocks a lane looks solid across it (Ed, 2026-12-08, question 490: he crashed into a 97 harvester that looked
 * as if a bike could ride between its tracks). For every kind in the obstacle catalogue, every build and turn and a
 * few variations, and the huge ladder's things: rays cast along the road at ride height, from behind, through each lane
 * the piece blocks. A lane is see-through where, at some place across it, nothing is met from the road up to a bike's
 * height within the first half of the hit-box's length while something stands over that place (daylight under a body
 * or between legs, not merely the room beside a narrow thing like a cone). No such gap may be wider than 10 cm drawn.
 * Daylight under a vehicle's chassis is what it looks like (Ed, 2026-12-10: "why? daylight under them is what they look
 * like"): a gap lower than a bike and its rider could pass through (CLEARANCE) is not a way through, and nothing fills it.
 *
 * And a titan arch's passage is the opposite: its middle lane is clear all the way through, up to well over a bike.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boxOf, CATALOGUE, catalogueModel, diagonalBoxes, variantModel, type Variant } from '../src/render/obstacleCatalogue';
import { COLUMN, LANE_READS_BLOCKED } from '../src/render/obstacleKit';
import type { Model } from '../src/render/obstacleModels';
import { ARCH_CLEAR } from '../src/render/bigMachines';
import type { SizeClass } from '../src/sim/sizeClasses';

const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const caster = new THREE.Raycaster();
const meshesOf = (m: Model): THREE.Mesh[] => Object.values(m.geos).filter((g): g is THREE.BufferGeometry => !!g).map((g) => new THREE.Mesh(g, material));

/** The first thing met by a ray, or null. */
function first(meshes: THREE.Mesh[], from: THREE.Vector3, dir: THREE.Vector3): THREE.Intersection | null {
  caster.set(from, dir);
  caster.far = 1000;
  return caster.intersectObjects(meshes, false)[0] ?? null;
}

/** Ride height in model units: the drawing is 1.25 larger and 1.3 taller, so 0.95 is about 1.5 m, a rider's shoulders. */
const RIDE_TOP = 0.95;
/**
 * Below this clearance a gap is daylight under a chassis, not a way through: two thirds of a rider's shoulders (RIDE_TOP,
 * about 1.5 m: a bike in play always carries its rider), so 1.0 m drawn at the hazard look's height (1.25 × 1.3) and
 * 0.78 m without it. It was 0.4 (0.65 m) until 2026-12-10, when vehicles were given skirts down to the road to pass;
 * Ed: no skirts, daylight under them, and the rule is about what a bike could get through.
 */
const CLEARANCE = RIDE_TOP * (2 / 3);
/** Across each lane, places this far apart, 0.5 either side of its centre (a bike's width and then some). */
const STEP_X = 0.05;

/**
 * The widest see-through gap in each of a model's lanes, model units (0 where it is solid). `half` is its hit-box's
 * half length: a lane counts as closed where something is met within that much of its end facing you (by z = 0).
 */
function gaps(m: Model, lanes: number, _half: number, boxes: number[] = []): number[] {
  const meshes = meshesOf(m);
  const back = new THREE.Vector3(0, 0, -1);
  const up = new THREE.Vector3(0, 1, 0);
  const out: number[] = [];
  for (let lane = 0; lane < lanes; lane++) {
    let run = 0;
    let worst = 0;
    for (let dx = -0.5; dx <= 0.5001; dx += STEP_X) {
      const x = lane * COLUMN + dx;
      let clear = RIDE_TOP + 1;
      for (let y = 0.05; y <= RIDE_TOP; y += 0.05) {
        const hit = first(meshes, new THREE.Vector3(x, y, 80), back);
        // (A long vehicle on a diagonal: each lane's box stands where the vehicle crosses it, `boxes`, relative to the first.)
        if (hit && hit.point.z >= (boxes[lane] ?? 0)) {
          clear = y;
          break;
        }
      }
      let over = false;
      for (let z = -12; z <= 12 && !over; z += 0.5) over = !!first(meshes, new THREE.Vector3(x, RIDE_TOP, z), up);
      if (over && clear >= CLEARANCE) worst = Math.max(worst, ++run);
      else run = 0;
    }
    out.push(Math.max(0, worst - 1) * STEP_X);
  }
  return out;
}

const halfOf = (cls: SizeClass): number => (cls === 'huge' ? 3 : boxOf(cls).L);

/**
 * How each lane of a legged machine reads from behind (LANE_READS_BLOCKED; Ed, 2026-12-10: "Can we relax this rule to a
 * degree"): across `span` either side of the lane's centre, a column is met where a ray along the road at some height
 * up to `top` meets the model anywhere along its hit-box (`half` either side of z = 0); the widest run of columns met at
 * no height (an opening from the road to `top`), and the share of the lane's width met.
 */
function reads(m: Model, lanes: number, half: number): { opening: number; cover: number }[] {
  const meshes = meshesOf(m);
  const back = new THREE.Vector3(0, 0, -1);
  const { top, span } = LANE_READS_BLOCKED;
  const out: { opening: number; cover: number }[] = [];
  for (let lane = 0; lane < lanes; lane++) {
    let run = 0;
    let worst = 0;
    let met = 0;
    let n = 0;
    for (let dx = -span; dx <= span + 1e-4; dx += STEP_X) {
      const x = lane * COLUMN + dx;
      let hit = false;
      for (let y = 0.05; y <= top + 1e-4 && !hit; y += 0.05) {
        const h = first(meshes, new THREE.Vector3(x, y, 80), back);
        hit = !!h && h.point.z >= -half;
      }
      n++;
      if (hit) {
        met++;
        run = 0;
      } else worst = Math.max(worst, ++run);
    }
    out.push({ opening: worst * STEP_X, cover: met / n });
  }
  return out;
}
/** Why a legged machine's lane does not read as blocked, or null. */
function readsFail(r: { opening: number; cover: number }): string | null {
  if (r.opening > LANE_READS_BLOCKED.opening + 1e-6) return `an opening ${r.opening.toFixed(2)} wide`;
  if (r.cover < LANE_READS_BLOCKED.cover) return `only ${Math.round(r.cover * 100)}% of it covered`;
  return null;
}

describe('what blocks a lane looks solid across it at ride height', () => {
  const solid = CATALOGUE.filter((v) => !v.arch);
  const failures: string[] = [];
  // (a giant mech's open middle is open in the rules, as an arch's passage: RULES.md, *Giant mechs*)
  const passage = (v: Variant): number => (v.id === 'giant-mech-3' ? 1 : v.id === 'giant-mech-5' ? 2 : -1);
  const check = (v: Variant, variation: number) => {
    const cls = v.classes[v.classes.length - 1];
    for (let b = 0; b < v.builds * (v.angles ?? 1); b++) {
      const boxes = v.diagonal ? diagonalBoxes(boxOf(cls as Exclude<SizeClass, 'huge'>), v.lanes, b & 1 ? 1 : -1)! : [];
      if (v.legs) {
        reads(variantModel(v, b, cls, variation), v.lanes, halfOf(cls)).forEach((r, lane) => {
          const why = readsFail(r);
          if (why) failures.push(`${v.id} build ${b} variation ${variation} (${cls}): lane ${lane} shows ${why}`);
        });
        continue;
      }
      const g = gaps(variantModel(v, b, cls, variation), v.lanes, halfOf(cls), boxes);
      g.forEach((w, lane) => {
        if (w > 0.08 && lane !== passage(v)) failures.push(`${v.id} build ${b} variation ${variation} (${cls}): lane ${lane} shows a gap ${w.toFixed(2)} wide`);
      });
    }
  };

  it('for every catalogue kind, build and turn, in three variations', () => {
    for (const v of solid) for (const variation of [0, 1, 77]) check(v, variation);
    // Each class a kind stands for (a kind of two classes is built to each one's box).
    for (const v of solid.filter((x) => x.classes.length > 1)) {
      if (v.legs) {
        reads(variantModel(v, 0, v.classes[0], 0), v.lanes, halfOf(v.classes[0])).forEach((r, lane) => {
          const why = readsFail(r);
          if (why) failures.push(`${v.id} as ${v.classes[0]}: lane ${lane} shows ${why}`);
        });
        continue;
      }
      const g = gaps(variantModel(v, 0, v.classes[0], 0), v.lanes, halfOf(v.classes[0]));
      g.forEach((w, lane) => {
        if (w > 0.08) failures.push(`${v.id} as ${v.classes[0]}: lane ${lane} shows a gap ${w.toFixed(2)} wide`);
      });
    }
    // The huge band's colossi at the bottom of the band, at a million and at the ceiling (they grow taller decade by decade).
    for (const v of solid.filter((x) => x.classes.includes('colossus'))) for (const tier of [0, 4, 13]) {
      for (let b = 0; b < v.builds; b++) {
        if (v.legs) {
          reads(variantModel(v, b, 'colossus', 3, tier), v.lanes, halfOf('colossus')).forEach((r, lane) => {
            const why = readsFail(r);
            if (why) failures.push(`${v.id} build ${b} as a colossus at tier ${tier}: lane ${lane} shows ${why}`);
          });
          continue;
        }
        const g = gaps(variantModel(v, b, 'colossus', 3, tier), v.lanes, halfOf('colossus'));
        g.forEach((w, lane) => {
          if (w > 0.08 && lane !== passage(v)) failures.push(`${v.id} build ${b} as a colossus at tier ${tier}: lane ${lane} shows a gap ${w.toFixed(2)} wide`);
        });
      }
    }
    expect(failures).toEqual([]);
  }, 120000);

  it('for the huge ladder: the pillar, the freight pods, the crane, the billboard, the rocket and the spires', () => {
    const bad: string[] = [];
    for (const level of [67, 71, 73, 79, 83, 89, 97, 211, 1009, 100003, 999999937]) {
      for (const id of [3, 40]) {
        const g = gaps(catalogueModel(level, id, 1), 1, 3);
        if (g[0] > 0.08) bad.push(`${level} (id ${id}): a gap ${g[0].toFixed(2)} wide`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('a titan arch\'s passage is clear', () => {
  const arches = CATALOGUE.filter((v) => v.arch);

  it('there are arches, each three lanes wide', () => {
    expect(arches.length).toBeGreaterThanOrEqual(3);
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

  it('its outer lanes are solid, as every blocked lane is', () => {
    for (const v of arches) {
      const g = gaps(variantModel(v, 0, 'titan', 0), 3, boxOf('titan').L);
      expect(g[0], v.id).toBeLessThanOrEqual(0.08);
      expect(g[2], v.id).toBeLessThanOrEqual(0.08);
    }
  });

  it('the passage is high: 6 m or more drawn (a bike is about 1.5 m, the camera rides 2 to 4 m up)', () => {
    expect(ARCH_CLEAR * 1.25 * 1.3).toBeGreaterThanOrEqual(6);
  });
});
