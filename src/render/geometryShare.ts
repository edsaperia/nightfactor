/**
 * One copy of each shape for every bike that has it (Ed's iPhone crash of 2026-12-10: a pack of 20 riders on
 * 3^20 held 3,328 shapes, 2,346 of them on the graphics card). Every rider of a prime in an era rides the same
 * machine (the prime is its seed), so twenty riders built twenty copies of every tyre, spoke, panel and limb, and
 * kept two copies of each (the parts, shown while the bike flies together, and the parts merged).
 *
 * `shareShapes(root)` looks at every shape under `root` and, where one with exactly the same vertices (every
 * attribute, the index, the groups) is already shared, puts that one on the mesh instead and frees its own; a
 * shape seen for the first time becomes the shared one. Shapes are counted: each shape the bike made, freed as it
 * always was (`dispose`, by the bike or a batch), lets go of the shared one, and the shared one is freed when the
 * last bike lets go. Drawing only: the same triangles in the same places, so the picture is the same.
 *
 * Only for shapes nothing changes after they are made: the pause screen's bikes (whose shapes the close detail
 * pass refines and repaints in place) never share.
 */
import * as THREE from 'three';

interface Entry {
  geo: THREE.BufferGeometry;
  refs: number;
  key: string;
}

const byKey = new Map<string, Entry[]>();
const entryOf = new WeakMap<THREE.BufferGeometry, Entry>();
const realDispose = THREE.BufferGeometry.prototype.dispose;
let live = 0;
let liveBytes = 0;
let saved = 0;

function words(a: ArrayLike<number> & { buffer: ArrayBufferLike; byteOffset: number; byteLength: number; BYTES_PER_ELEMENT: number }): Uint32Array | Uint16Array | Uint8Array {
  if (a.BYTES_PER_ELEMENT === 4 && a.byteOffset % 4 === 0) return new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2);
  if (a.BYTES_PER_ELEMENT === 2 && a.byteOffset % 2 === 0) return new Uint16Array(a.buffer, a.byteOffset, a.byteLength >> 1);
  return new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
}

type Arr = THREE.TypedArray;

function hashArray(h1: number, h2: number, arr: Arr): [number, number] {
  const w = words(arr as never);
  for (let i = 0; i < w.length; i++) {
    const x = w[i];
    h1 = Math.imul(h1 ^ x, 0x01000193);
    h2 = Math.imul(h2 + x, 0x5bd1e995) ^ (h2 >>> 15);
  }
  return [h1 >>> 0, h2 >>> 0];
}

function sameArray(a: Arr, b: Arr): boolean {
  if (a === b) return true;
  if (a.constructor !== b.constructor || a.length !== b.length) return false;
  const x = words(a as never), y = words(b as never);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/** A key for the shape's layout and contents, or null where it cannot be shared. */
export function keyOf(g: THREE.BufferGeometry): string | null {
  if (Object.keys(g.morphAttributes).length) return null;
  const names = Object.keys(g.attributes).sort();
  let h1 = 0x811c9dc5, h2 = 0x9747b28c;
  let layout = `${g.drawRange.start},${g.drawRange.count}|${g.groups.map((gr) => `${gr.start},${gr.count},${gr.materialIndex}`).join(';')}|`;
  for (const n of names) {
    const a = g.attributes[n] as THREE.BufferAttribute;
    if (!(a as THREE.BufferAttribute).isBufferAttribute) return null; // interleaved: left alone
    layout += `${n}:${a.itemSize}${a.normalized ? 'n' : ''}${a.array.constructor.name}${a.array.length},`;
    [h1, h2] = hashArray(h1, h2, a.array);
  }
  if (g.index) {
    layout += `i${g.index.array.constructor.name}${g.index.array.length}`;
    [h1, h2] = hashArray(h1, h2, g.index.array);
  }
  return `${layout}#${h1.toString(36)}.${h2.toString(36)}`;
}

function sameShape(a: THREE.BufferGeometry, b: THREE.BufferGeometry): boolean {
  for (const n of Object.keys(a.attributes)) {
    const y = b.attributes[n] as THREE.BufferAttribute | undefined;
    if (!y || !sameArray((a.attributes[n] as THREE.BufferAttribute).array, y.array)) return false;
  }
  if (!!a.index !== !!b.index) return false;
  return !a.index || sameArray(a.index.array, b.index!.array);
}

function bytesOf(g: THREE.BufferGeometry): number {
  let n = g.index ? g.index.array.byteLength : 0;
  for (const a of Object.values(g.attributes)) n += (a as THREE.BufferAttribute).array.byteLength;
  return n;
}

function release(e: Entry): void {
  if (--e.refs > 0) return;
  const list = byKey.get(e.key);
  if (list) {
    const i = list.indexOf(e);
    if (i >= 0) list.splice(i, 1);
    if (!list.length) byKey.delete(e.key);
  }
  live--;
  liveBytes -= bytesOf(e.geo);
  realDispose.call(e.geo);
}

/** The shared shape for `g` (counted once more), or `g` itself when it cannot be shared. */
function acquire(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const had = entryOf.get(g);
  if (had) return g; // already shared (this bike's own part kept from before)
  const key = keyOf(g);
  if (!key) return g;
  const list = byKey.get(key) ?? [];
  const e = list.find((x) => sameShape(x.geo, g));
  if (e) {
    e.refs++;
    saved++;
    // Its own copy is never drawn: free it now, and let its owner's dispose let go of the shared one, once.
    realDispose.call(g);
    let done = false;
    g.dispose = () => {
      if (done) return;
      done = true;
      release(e);
    };
    return e.geo;
  }
  const mine: Entry = { geo: g, refs: 1, key };
  list.push(mine);
  byKey.set(key, list);
  entryOf.set(g, mine);
  live++;
  liveBytes += bytesOf(g);
  g.dispose = () => release(mine);
  return g;
}

/**
 * Share every shape under `root` that is not shared yet. Each distinct shape is counted once, whatever number
 * of meshes wear it, as it is freed once by whatever made it.
 */
export function shareShapes(root: THREE.Object3D): void {
  const swap = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    let s = swap.get(m.geometry);
    if (!s) {
      s = acquire(m.geometry);
      swap.set(m.geometry, s);
    }
    m.geometry = s;
  });
}

/**
 * A shape of its own for a mesh about to change its shape in place (riderBody.ts lays the number onto a game
 * body's back): a copy if the mesh wears a shared shape, which the caller frees; null if it already has its own.
 * The shared one stays counted until its owner frees it, as before.
 */
export function ownShape(mesh: THREE.Mesh): THREE.BufferGeometry | null {
  if (!entryOf.has(mesh.geometry)) return null;
  mesh.geometry = mesh.geometry.clone();
  return mesh.geometry;
}

/** For the crash report and the tests: shared shapes alive, their vertex and index bytes, and copies saved so far. */
export function shareReport(): { live: number; mb: number; saved: number } {
  return { live, mb: liveBytes / 1048576, saved };
}
