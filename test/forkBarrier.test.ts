import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { edgeParts, NO_REFLECT } from '../src/render/world';
import { SURFACES, keepsClear, type Surface } from '../src/render/surfaces';

/**
 * The barrier between a fork's two branches is one thing whichever branch you are on (Ed, 2026-12-10, seed 6046:
 * "On my left there is a barrier between two paths, and depending on which path you are on the barrier changes
 * look"). Past the fork the divide is lined by two barriers, your road's and the other branch's (a side road), and
 * which of them is "yours" swaps when you change branch. Only your road's barriers had their wash of neon light on
 * the road, so the glow jumped from one to the other. Now each edge is built by one function for both kinds of road.
 */
function parts(side: -1 | 1, main: boolean) {
  const follow = (mat: THREE.Material) => mat;
  const color = new THREE.Color(side < 0 ? 0x9cff3a : 0xff8a1c);
  return edgeParts({
    side, main, color, follow, roadLength: 400, along: 40, roadZ: -150,
    barrierGeo: new THREE.BoxGeometry(0.5, 1, 400),
    stripGeo: new THREE.BoxGeometry(0.06, 0.1, 400),
    glowTex: new THREE.Texture(),
    tint: (target, src, k) => void target.copy(src).multiplyScalar(k),
  });
}

/** What a part looks like, leaving out whose road it is on. */
function look(m: THREE.Mesh) {
  const mat = m.material as THREE.MeshStandardMaterial & THREE.MeshBasicMaterial;
  return {
    kind: m.name.replace(' (side)', '').replace(/ (left|right)$/, ''),
    material: mat.type,
    color: mat.color.getHexString(),
    blending: mat.blending,
    map: !!mat.map,
    position: m.position.toArray().map((v) => Math.round(v * 100) / 100),
    geometry: m.geometry.type,
  };
}

describe('the barrier between two branches is drawn the same whichever branch you are on', () => {
  for (const side of [-1, 1] as const) {
    it(`a road's ${side < 0 ? 'left' : 'right'} edge: barrier, neon strip and wash, on your road and on a side road alike`, () => {
      const yours = parts(side, true).map(look);
      const theirs = parts(side, false).map(look);
      expect(yours.map((p) => p.kind)).toEqual(['barrier', 'neon strip', 'edge wash']);
      // Every part, its colour, its material and where it stands, apart from the lift of the wash (below).
      expect(theirs.map(({ position, ...p }) => p)).toEqual(yours.map(({ position, ...p }) => p));
      expect(theirs.slice(0, 2).map((p) => p.position)).toEqual(yours.slice(0, 2).map((p) => p.position));
    });
  }

  it('the divide: the left branch\'s right edge and the right branch\'s left edge show the same parts from either branch', () => {
    // On the right branch, the divide is your left edge and the other branch's right edge; on the left branch, the
    // other way about. The set of things standing along it is the same either way.
    const fromRight = [...parts(-1, true), ...parts(1, false)].map(look).map((p) => `${p.kind} ${p.color}`).sort();
    const fromLeft = [...parts(1, true), ...parts(-1, false)].map(look).map((p) => `${p.kind} ${p.color}`).sort();
    expect(fromLeft).toEqual(fromRight);
  });

  it("a side road's wash keeps as clear of its road as yours does of yours", () => {
    const side = parts(1, false).find((m) => m.name.startsWith('edge wash'))!;
    const mat = side.material as THREE.Material;
    expect(mat.polygonOffset).toBe(true);
    const rel = (s: Surface) => (s.offset ? s.offset.factor + s.offset.units : 0);
    expect(rel(SURFACES.edgeWashSide) - rel(SURFACES.roadSide)).toBe(rel(SURFACES.edgeWash) - rel(SURFACES.roadYours));
    expect(mat.polygonOffsetFactor + mat.polygonOffsetUnits).toBe(rel(SURFACES.edgeWashSide));
    expect(side.position.y).toBe(SURFACES.edgeWashSide.lift);
    expect(keepsClear(SURFACES.roadSide, 0, SURFACES.edgeWashSide, SURFACES.edgeWashSide.lift)).toBe(true);
  });

  it('only the reflection tells them apart: a side road is left out of the wet road, which mirrors your road', () => {
    for (const m of parts(1, false)) expect(m.layers.isEnabled(NO_REFLECT), m.name).toBe(true);
    const [barrier, strip] = parts(1, true);
    expect(barrier.layers.isEnabled(NO_REFLECT)).toBe(false);
    expect(strip.layers.isEnabled(NO_REFLECT)).toBe(false);
  });
});
