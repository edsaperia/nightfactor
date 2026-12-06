/**
 * Keeping a wreck on top of the road (Ed, 2026-12-06: "wipeout bike clips into the floor"). A bike
 * that goes over rolls right round, so its lowest point is sometimes a footrest, sometimes the
 * rider's helmet, sometimes the top of a fairing: the wreck is lifted by however far its lowest
 * point, as it is turned now, reaches below its middle.
 *
 * The model's outermost points are found once, when it becomes a wreck. A wreck rolls about its own
 * length, turns about the upright, and is pitched to lie along the road (wrecks.ts), so the way down
 * to the road, seen from the model, always lies in the plane across its length: its lowest point is
 * then always a corner of its outline seen end on, exactly. Those corners are kept, and for any other
 * way it might be turned, the vertex that reaches furthest in each of a spread of directions (to a
 * couple of centimetres). A couple of hundred points are quick to turn every frame, and finding them
 * is a few milliseconds for a bike, once, at the crash.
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

const DIRS = directions(64);

/** Which of these 2D points are corners of their convex outline (Andrew's monotone chain). */
function outline(u: Float64Array, v: Float64Array): number[] {
  const idx = Array.from(u, (_, i) => i).sort((a, b) => u[a] - u[b] || v[a] - v[b]);
  const cross = (o: number, a: number, b: number) => (u[a] - u[o]) * (v[b] - v[o]) - (v[a] - v[o]) * (u[b] - u[o]);
  const hull: number[] = [];
  for (const pass of [idx, [...idx].reverse()]) {
    const start = hull.length;
    for (const i of pass) {
      while (hull.length >= start + 2 && cross(hull[hull.length - 2], hull[hull.length - 1], i) <= 0) hull.pop();
      hull.push(i);
    }
    hull.pop();
  }
  return hull;
}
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
  const all: number[] = [];
  root.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    const pos = mesh.isMesh ? mesh.geometry?.attributes.position : undefined;
    if (!pos) return;
    rel.multiplyMatrices(inverse, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(rel);
      all.push(p.x, p.y, p.z);
    }
  });
  const count = all.length / 3;
  const keep = new Set<number>();
  // The outline seen end on (along z).
  const u = new Float64Array(count);
  const v = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    u[i] = all[i * 3];
    v[i] = all[i * 3 + 1];
  }
  for (const i of outline(u, v)) keep.add(i);
  // The furthest corner each way, for any other turn.
  const n = DIRS.length / 3;
  for (let k = 0; k < n; k++) {
    let best = -Infinity;
    let at = -1;
    for (let i = 0; i < count; i++) {
      const s = all[i * 3] * DIRS[k * 3] + all[i * 3 + 1] * DIRS[k * 3 + 1] + all[i * 3 + 2] * DIRS[k * 3 + 2];
      if (s > best) {
        best = s;
        at = i;
      }
    }
    if (at >= 0) keep.add(at);
  }
  // The same corner can be kept twice (parts share corners): once each.
  const seen = new Set<string>();
  const unique: number[] = [];
  for (const i of keep) {
    const key = `${all[i * 3]},${all[i * 3 + 1]},${all[i * 3 + 2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(i);
  }
  const out = new Float32Array(unique.length * 3);
  let j = 0;
  for (const i of unique) {
    out[j++] = all[i * 3];
    out[j++] = all[i * 3 + 1];
    out[j++] = all[i * 3 + 2];
  }
  return out;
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
