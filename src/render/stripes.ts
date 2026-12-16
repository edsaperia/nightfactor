/**
 * Go-faster stripes (Ed, 2026-12-09: "occasional go-faster stripes would be nice too"). Drawing only.
 *
 * A stripe is a thin ribbon laid along the top of a bike's bodywork from tail to nose: rays cast straight down
 * onto the bike's own painted parts find the surface at each step along, at both edges of the stripe, and the
 * ribbon sits a few millimetres above it, broken wherever the rays find no paint (over the seat, between
 * panels). All of a bike's stripes are one mesh. Built in profile space (x forward, y up, z across).
 */
import * as THREE from 'three';
import { keyOf } from './geometryShare';

export interface StripeLook {
  /** the stripes' centres across the bike (0 for one down the middle) and each one's half width */
  centres: number[];
  half: number;
}

/** How a bike is striped, if it is, from a number of its own (0 to 1 each): about two in five are. */
export function stripeLook(a: number, b: number, bodyWidth: number): StripeLook | null {
  if (a >= 0.4) return null;
  // twin stripes either side of the middle, or one broad one down it
  return b < 0.6
    ? { centres: [-bodyWidth * 0.17, bodyWidth * 0.17], half: bodyWidth * 0.075 }
    : { centres: [0], half: bodyWidth * 0.13 };
}

const down = new THREE.Vector3(0, -1, 0);

/**
 * Lay stripes over `paint` (meshes under `root`, whose matrices are up to date) from `fromX` to `toX`.
 * Returns the geometry, or null if the rays found nothing.
 */
export function stripeGeometry(root: THREE.Object3D, paint: THREE.Object3D[], look: StripeLook, fromX: number, toX: number, top: number): THREE.BufferGeometry | null {
  const steps = stripeGeometrySteps(root, paint, look, fromX, toX, top);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * `stripeGeometry` in steps, a few rays to each (the rays are most of a striped bike's build, up to 24 ms in one piece:
 * a bike built ahead over several frames lays them a few at a time, bike.ts buildBikeSteps).
 */
export function* stripeGeometrySteps(root: THREE.Object3D, paint: THREE.Object3D[], look: StripeLook, fromX: number, toX: number, top: number): Generator<void, THREE.BufferGeometry | null> {
  root.updateMatrixWorld(true);
  // (laid once for each bodywork: the rays are most of a striped bike's build, and every bike of a prime and era
  // has the same bodywork, so the next one, a pack's or a respawn's, takes a copy of what they found)
  const key = stripeKey(paint, look, fromX, toX, top);
  if (key !== null && laid.has(key)) {
    const was = laid.get(key)!;
    laid.delete(key);
    laid.set(key, was);
    return was ? was.clone() : null;
  }
  const g = yield* layStripes(paint, look, fromX, toX, top);
  if (key !== null) {
    laid.set(key, g ? g.clone() : null);
    if (laid.size > LAID_KEEP) laid.delete(laid.keys().next().value!);
  }
  return g;
}

/** pairs of rays cast to a step of `stripeGeometrySteps` */
const RAYS_A_STEP = 6;

/** Stripes laid, by everything the rays see (stripeKey): a copy each, kept for the bodyworks most recently striped. */
const laid = new Map<string, THREE.BufferGeometry | null>();
const LAID_KEEP = 48;

/** What the rays see: each painted part's shape (geometryShare.ts keyOf), where it is, the side it is hit from, and the stripes' layout. */
function stripeKey(paint: THREE.Object3D[], look: StripeLook, fromX: number, toX: number, top: number): string | null {
  let key = `${look.centres.join(',')}|${look.half}|${fromX}|${toX}|${top}`;
  for (const o of paint) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return null;
    const shape = keyOf(m.geometry);
    if (shape === null) return null;
    key += `|${shape}@${m.matrixWorld.elements.join(',')}/${m.material.side}/${m.visible ? 1 : 0}/${m.layers.mask}`;
  }
  return key;
}

function* layStripes(paint: THREE.Object3D[], look: StripeLook, fromX: number, toX: number, top: number): Generator<void, THREE.BufferGeometry | null> {
  const ray = new THREE.Raycaster();
  const pos: number[] = [];
  const idx: number[] = [];
  const steps = Math.max(12, Math.round((toX - fromX) / 0.04));
  const hitAt = (x: number, z: number): THREE.Vector3 | null => {
    ray.set(new THREE.Vector3(x, top, z), down);
    const hit = ray.intersectObjects(paint, false)[0];
    if (!hit || !hit.face) return null;
    // lift it off the paint along the surface's normal
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    // (the bodywork is drawn from both sides, so a face may be wound either way: take the side facing up)
    if (n.y < 0) n.negate();
    if (n.y < 0.25) return null;
    return hit.point.clone().addScaledVector(n, 0.005);
  };
  for (const c of look.centres) {
    let prev: [THREE.Vector3, THREE.Vector3] | null = null;
    for (let i = 0; i <= steps; i++) {
      const x = fromX + ((toX - fromX) * i) / steps;
      const l = hitAt(x, c - look.half);
      const r = hitAt(x, c + look.half);
      // (a break where either edge leaves the paint, or the surface jumps: a gap, a step to another part)
      const ok = l && r && Math.abs(l.y - r.y) < look.half * 1.5;
      if (ok && prev && Math.abs(prev[0].y - l!.y) < 0.06) {
        const base = pos.length / 3;
        pos.push(prev[0].x, prev[0].y, prev[0].z, prev[1].x, prev[1].y, prev[1].z, l!.x, l!.y, l!.z, r!.x, r!.y, r!.z);
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
      prev = ok ? [l!, r!] : null;
      if (i % RAYS_A_STEP === RAYS_A_STEP - 1) yield;
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
