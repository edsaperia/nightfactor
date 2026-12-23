/**
 * Marching cubes, for the caves' rock (caveMesh.ts) and the clouds (cloudMesh.ts): the triangles for each way a cube's corners
 * can be solid, made from one rule for a cube's face: where two opposite corners are solid they are kept apart. Both cubes that share a face read
 * it alike, so the surface has no holes. Pure.
 */
/** a cube's six faces, each its corners in turn as seen from outside; a corner is numbered by its bits: x 1, y 2, z 4 */
export const CUBE_FACES: number[][] = [];
for (let axis = 0; axis < 3; axis++) for (let far = 0; far < 2; far++) {
  const p = 1 << ((axis + 1) % 3), q = 1 << ((axis + 2) % 3), base = far << axis;
  CUBE_FACES.push(far ? [base, base | p, base | p | q, base | q] : [base, base | q, base | p | q, base | p]);
}
/**
 * The surface's edges on one face: each run of solid corners round it is cut off by a line from where the run begins to where it ends.
 * All go the same way round, so they join into loops that face the air. `link(a, b)` is given corner pairs [clear, solid] by their places round the face.
 */
export function runs(n: number, solid: (i: number) => boolean, link: (a: number, b: number) => void): void {
  for (let i = 0; i < n; i++) {
    if (solid(i) || !solid((i + 1) % n)) continue;
    let j = (i + 1) % n;
    while (solid((j + 1) % n)) j = (j + 1) % n;
    link(i, j);
  }
}
/** a cube's edge, by the corners at its ends: its low corner * 3 + the axis it goes along */
export const cubeEdge = (a: number, b: number): number => Math.min(a, b) * 3 + Math.log2(a ^ b);
/** For each way a cube's corners can be solid (a bit each): triangles, each corner an edge of the cube (low corner * 3 + axis). */
export const CUBES: number[][] = Array.from({ length: 256 }, (_, mask) => {
  const next = new Map<number, number>();
  for (const f of CUBE_FACES) runs(4, (i) => ((mask >> f[i]) & 1) === 1, (a, b) => next.set(cubeEdge(f[a], f[(a + 1) % 4]), cubeEdge(f[b], f[(b + 1) % 4])));
  return fans(next);
});
/** loops, each followed round and cut into triangles */
export function fans(next: Map<number, number>): number[] {
  const out: number[] = [];
  for (const [start] of next) {
    if (!next.has(start)) continue;
    const loop: number[] = [];
    for (let e = start; next.has(e);) { loop.push(e); const n = next.get(e)!; next.delete(e); e = n; }
    for (let i = 2; i < loop.length; i++) out.push(loop[0], loop[i - 1], loop[i]);
  }
  return out;
}
