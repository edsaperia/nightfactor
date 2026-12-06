/**
 * Keeping a wreck on top of the road (Ed, 2026-12-06: "wipeout bike clips into the floor"). A bike
 * that goes over rolls right round, so its lowest point is sometimes a footrest, sometimes the
 * rider's helmet, sometimes the top of a fairing: the wreck is lifted by however far its lowest
 * point, as it is turned now, reaches below its middle.
 *
 * The model's outermost points are found once, when it becomes a wreck: for each of a spread of
 * directions, the vertex that reaches furthest that way. Whichever way the model is then turned, its
 * lowest point is one of these (to within about 2 cm on a bike: a scrape), and a hundred or so
 * points are quick to turn every frame. Finding them takes about 5 ms for a bike of 7,000 corners,
 * once, at the crash.
 */
import * as THREE from 'three';

/** Directions spread evenly over a sphere (a Fibonacci spiral). */
function directions(n: number): Float32Array {
  const out = new Float32Array(n * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    out[i * 3] = Math.cos(golden * i) * r;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = Math.sin(golden * i) * r;
  }
  return out;
}

const DIRS = directions(128);
const inverse = new THREE.Matrix4();
const rel = new THREE.Matrix4();
const p = new THREE.Vector3();

/**
 * The outermost points of everything visible under `root`, in the space root's children are placed in
 * (x, y, z, x, y, z, ...). Call it with the model as it will be drawn (the wheels on, the rider seated).
 */
export function hullPoints(root: THREE.Object3D): Float32Array {
  root.updateMatrixWorld(true);
  inverse.copy(root.matrixWorld).invert();
  const n = DIRS.length / 3;
  const best = new Float64Array(n).fill(-Infinity);
  const at = new Float32Array(n * 3);
  root.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    const pos = mesh.isMesh ? mesh.geometry?.attributes.position : undefined;
    if (!pos) return;
    rel.multiplyMatrices(inverse, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(rel);
      for (let k = 0; k < n; k++) {
        const s = p.x * DIRS[k * 3] + p.y * DIRS[k * 3 + 1] + p.z * DIRS[k * 3 + 2];
        if (s > best[k]) {
          best[k] = s;
          at[k * 3] = p.x;
          at[k * 3 + 1] = p.y;
          at[k * 3 + 2] = p.z;
        }
      }
    }
  });
  // The same vertex is often outermost in several directions: keep each once.
  const seen = new Set<string>();
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    if (best[k] === -Infinity) continue;
    const key = `${at[k * 3]},${at[k * 3 + 1]},${at[k * 3 + 2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(at[k * 3], at[k * 3 + 1], at[k * 3 + 2]);
  }
  return new Float32Array(out);
}

/**
 * How far the lowest of `points`, turned by `turn` about the origin, reaches below the origin
 * (negative: below it), measured upright from a road through the origin that climbs `slope` metres
 * per metre ahead (forward is -z). 0 for no points.
 */
export function lowestPoint(points: Float32Array, turn: THREE.Quaternion, slope = 0): number {
  let low = Infinity;
  for (let i = 0; i < points.length; i += 3) {
    p.set(points[i], points[i + 1], points[i + 2]).applyQuaternion(turn);
    // The road under this point is `slope * -z` high.
    const h = p.y + slope * p.z;
    if (h < low) low = h;
  }
  return low === Infinity ? 0 : low;
}
