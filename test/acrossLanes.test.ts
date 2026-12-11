/**
 * Long vehicles on a diagonal across two, three or four lanes, at their full size (Ed, 2026-12-10: "all long vehicles
 * can come in 2 lane variants where they are across two lanes at different angles", "and on their sides", and question
 * 566: "why would you shrink a vehicle? if they want to fit on two lanes, they can sit on a diagonal"). Laid by
 * layDiagonal where diagonalOf (src/sim/diagonal.ts) puts them, the same geometry the rules stand each lane's obstacle
 * by (diagonalStagger), so each lane is met where the vehicle is. The van on its side across two lanes fits at its own size
 * without a diagonal (layAcross).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boxOf, CATALOGUE, diagonalBoxes, variantModel } from '../src/render/obstacleCatalogue';
import { COLUMN } from '../src/render/obstacleKit';
import type { Model } from '../src/render/obstacleModels';
import { diagonalOf } from '../src/sim/diagonal';
import { diagonalStagger, OBSTACLE_SCALE } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

/** Ride height in model units (as test/solidLanes.test.ts: about 1.5 m drawn). */
const RIDE_TOP = 0.95;
/** 2.5 m drawn, in model units (1.25 larger): below it nothing may reach outside a piece's lanes. */
const OPEN_TOP = 2.5 / 1.25;
/** How far past its outer lane's edge a vertex may be (model units, 4 cm drawn): rounding, not a part. */
const EDGE_SLACK = 0.03;
const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const caster = new THREE.Raycaster();
const solidOf = (m: Model) => (['paint', 'metal'] as const).map((s) => m.geos[s]).filter((g): g is THREE.BufferGeometry => !!g).map((g) => new THREE.Mesh(g, material));

/** The long vehicles of the large classes, one lane each: every one comes on a diagonal across two lanes. */
const LONG = ['bus', 'box-truck', 'refuse', 'fire-engine', 'flatbed', 'robo-bus', 'tanker', 'artic', 'transporter'];
const DIAGONAL = CATALOGUE.filter((v) => v.diagonal);
const variant = (id: string) => {
  const v = CATALOGUE.find((x) => x.id === id);
  if (!v) throw new Error(`no ${id}`);
  return v;
};

/**
 * Why a diagonal build does not close every lane at ride height in the front half of that lane's own box, or reaches
 * outside its lanes below 2.5 m (none: an empty list).
 */
function closes(v: (typeof CATALOGUE)[number], b: number, variation: number): string[] {
  const bad: string[] = [];
  const cls = v.classes[0] as 'truck' | 'heavy';
  const box = boxOf(cls);
  const meshes = solidOf(variantModel(v, b, cls, variation));
  const boxes = diagonalBoxes(box, v.lanes, b & 1 ? 1 : -1)!;
  const what = `${v.id} build ${b} variation ${variation}`;
  for (let lane = 0; lane < v.lanes; lane++) {
    let run = 0;
    for (let dx = -0.5; dx <= 0.5001; dx += 0.05) {
      let met = false;
      for (let y = 0.1; y <= RIDE_TOP && !met; y += 0.1) {
        caster.set(new THREE.Vector3(lane * COLUMN + dx, y, 80), new THREE.Vector3(0, 0, -1));
        const hit = caster.intersectObjects(meshes, false)[0];
        met = !!hit && hit.point.z >= boxes[lane] && hit.point.z <= boxes[lane] + box.L + 0.3;
      }
      // (a sliver of two samples, 10 cm, allowed at a tapered end: test/solidLanes.test.ts allows 8 where something stands over it)
      run = met ? 0 : run + 1;
      if (run > 2) bad.push(`${what}: lane ${lane} open at ${(lane * COLUMN + dx).toFixed(2)}`);
    }
  }
  let minX = Infinity;
  let maxX = -Infinity;
  for (const m of meshes) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) >= OPEN_TOP) continue;
      minX = Math.min(minX, p.getX(i));
      maxX = Math.max(maxX, p.getX(i));
    }
  }
  // Nothing of it below 2.5 m reaches into a lane the rules leave open (the coordinator's review, 2026-12-10: a nose in
  // an open lane would have players dodge needlessly or ride through a truck); a raised ladder above may.
  const edge = COLUMN / 2 + EDGE_SLACK;
  if (minX < -edge || maxX > (v.lanes - 1) * COLUMN + edge) bad.push(`${what}: reaches ${minX.toFixed(2)} to ${maxX.toFixed(2)} across below 2.5 m`);
  return bad;
}

describe('long vehicles on a diagonal across lanes', () => {
  it('every long vehicle of the large classes comes on a diagonal across two lanes, on its wheels, and most on their sides', () => {
    // The tanker is the exception: turned flat enough to stay inside two lanes, its rounded tank end leaves the
    // nearer lane open at ride height, so it comes across three and four only.
    expect(CATALOGUE.some((v) => v.id === 'tanker-across2')).toBe(false);
    for (const id of LONG.filter((id) => id !== 'tanker')) {
      expect(variant(id).lanes).toBe(1);
      const d = variant(`${id}-across2`);
      expect(d.diagonal).toBe(true);
      expect(d.lanes).toBe(2);
      expect(d.classes).toEqual(variant(id).classes);
      const lyings = Array.from({ length: d.builds }, (_, b) => d.buildName!(b));
      expect(lyings.some((n) => n.startsWith('on its wheels'))).toBe(true);
      // (Turned by its own footprint to stay inside two lanes, the lorry and the car transporter on their sides leave a
      // lane open at ride height, and the robo-bus on its side reaches out of its lanes below 2.5 m: those come on their
      // wheels, the lorry on its roof too.)
      if (!['artic', 'robo-bus', 'transporter'].includes(id)) expect(lyings.some((n) => n.startsWith('on its side'))).toBe(true);
    }
    // The longest across three, and the heavy class's across four too (the large class's are too short to reach).
    for (const id of ['bus', 'artic', 'tanker', 'transporter', 'tram']) expect(variant(`${id}-across3`).diagonal).toBe(true);
    for (const id of ['artic', 'tanker', 'transporter', 'tram']) expect(variant(`${id}-across4`).classes).toEqual(['heavy']);
    expect(CATALOGUE.some((v) => v.diagonal && v.lanes === 4 && v.classes.includes('truck'))).toBe(false);
  });

  it('at its full size, never shrunk', () => {
    for (const v of DIAGONAL) {
      const cls = v.classes[0] as 'truck' | 'heavy';
      const box = boxOf(cls);
      const m = variantModel(v, 0, cls, 0);
      const b = new THREE.Box3();
      for (const g of [m.geos.paint, m.geos.metal]) if (g) b.union(new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute));
      // Its footprint's diagonal is at least as long as the vehicle (the class's length).
      expect(Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z), v.id).toBeGreaterThan(box.L * 2 * 0.9);
    }
  });

  it('closes every lane at ride height in the front half of that lane\'s own box, and stays inside its lanes, every build in three variations', () => {
    const bad: string[] = [];
    for (const v of DIAGONAL) for (let b = 0; b < v.builds; b++) for (const variation of [0, 1, 77]) bad.push(...closes(v, b, variation));
    expect(bad).toEqual([]);
  }, 180000);

  it('on its side, its roof or its underside toward you by the build\'s dice (question 600), every lane closed either way', () => {
    const bad: string[] = [];
    for (const v of DIAGONAL) for (let b = 0; b < v.builds; b++) {
      if (!v.buildName!(b).startsWith('on its side')) continue;
      const cls = v.classes[0] as 'truck' | 'heavy';
      const seen = new Set<string>();
      for (let variation = 0; variation < 24 && seen.size < 2; variation++) {
        const face = /its (roof|underside) toward you/.exec(variantModel(v, b, cls, variation).name ?? '')?.[1];
        if (!face) bad.push(`${v.id} build ${b} variation ${variation}: no face named`);
        if (!face || seen.has(face)) continue;
        seen.add(face);
        bad.push(...closes(v, b, variation));
      }
      if (seen.size < 2) bad.push(`${v.id} build ${b}: only its ${[...seen]} toward you in 24 variations`);
    }
    expect(bad).toEqual([]);
  }, 180000);

  it('the van on its side across two lanes fits at its own size, met over both lanes in the front half of its box, roof or underside toward you', () => {
    const v = variant('van-side-across');
    const box = boxOf('van');
    const faces = new Set<string>();
    // (variations 0 and 1 give each build each face, question 600)
    for (let b = 0; b < v.builds; b++) for (const variation of [0, 1]) {
      const m = variantModel(v, b, 'van', variation);
      faces.add(/its (roof|underside) toward you/.exec(m.name ?? '')?.[1] ?? 'none');
      const meshes = solidOf(m);
      for (const centre of [0, COLUMN]) for (let dx = -0.5; dx <= 0.5001; dx += 0.1) {
        let met = false;
        for (let y = 0.1; y <= RIDE_TOP && !met; y += 0.1) {
          caster.set(new THREE.Vector3(centre + dx, y, 80), new THREE.Vector3(0, 0, -1));
          const hit = caster.intersectObjects(meshes, false)[0];
          met = !!hit && hit.point.z >= 0 && hit.point.z <= box.L + 0.3;
        }
        expect(met, `build ${b} variation ${variation} at ${(centre + dx).toFixed(1)}`).toBe(true);
      }
    }
    expect([...faces].sort()).toEqual(['roof', 'underside']);
  });
});

describe('the diagonal (src/sim/diagonal.ts)', () => {
  const truck = boxOf('truck');
  const heavy = boxOf('heavy');
  it('lies shallower across two lanes, steeper across more; the large class reaches three, the heavy four', () => {
    for (const b of [truck, heavy]) {
      const t2 = diagonalOf(b.L * 2, b.W * 2, 2, COLUMN, b.L)!;
      const t3 = diagonalOf(b.L * 2, b.W * 2, 3, COLUMN, b.L)!;
      expect(t2.turn).toBeGreaterThan(0.15);
      expect(t3.turn).toBeGreaterThan(t2.turn);
    }
    expect(diagonalOf(truck.L * 2, truck.W * 2, 4, COLUMN, truck.L)).toBeNull();
    expect(diagonalOf(heavy.L * 2, heavy.W * 2, 4, COLUMN, heavy.L)!.turn).toBeGreaterThan(diagonalOf(heavy.L * 2, heavy.W * 2, 3, COLUMN, heavy.L)!.turn);
  });

  it('stands neighbouring lanes\' boxes overlapping along the road, so nothing slips between them; mirrored for the other slant', () => {
    for (const b of [truck, heavy]) for (const lanes of [2, 3, 4]) {
      const right = diagonalOf(b.L * 2, b.W * 2, lanes, COLUMN, b.L, 1);
      if (!right) continue;
      for (let i = 1; i < lanes; i++) expect(Math.abs(right.boxes[i] - right.boxes[i - 1])).toBeLessThan(2 * b.L);
      // The right end nearer: the right lane's box nearer the bikes (+z).
      expect(right.boxes[lanes - 1]).toBeGreaterThan(right.boxes[0]);
      const left = diagonalOf(b.L * 2, b.W * 2, lanes, COLUMN, b.L, -1)!;
      expect(left.boxes).toEqual([...right.boxes].reverse());
      expect(left.turn).toBe(-right.turn);
    }
  });

  it('is where the rules stand each lane (diagonalStagger), in metres along the road', () => {
    for (const [level, lanes] of [[41, 2], [41, 3], [53, 2], [53, 3], [53, 4]] as const) {
      for (const slant of [1, -1] as const) {
        const st = diagonalStagger(level, lanes, slant, tuning)!;
        const zs = diagonalBoxes(level >= 47 ? heavy : truck, lanes, slant)!;
        // The rules' distance along the road falls as the model's z rises (toward the bikes).
        for (let i = 1; i < lanes; i++) expect(st[i] - st[0]).toBeCloseTo((zs[i] - zs[0]) * OBSTACLE_SCALE, 6);
        expect(Math.min(...st)).toBeCloseTo(0, 9);
      }
    }
    expect(diagonalStagger(41, 4, 1, tuning)).toBeNull();
    expect(diagonalStagger(23, 2, 1, tuning)).toBeNull();
  });
});
