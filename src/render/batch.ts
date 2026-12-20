/**
 * Fewer draw calls for models made of many small parts. Meshes that never move
 * relative to a common parent (the parts of a wheel, of a rider's arm, of a
 * bike's frame once it is assembled) are merged into one mesh per material
 * under that parent, and drawn instead of the parts. The parts are kept, hidden,
 * and can be shown again (a bike flies apart part by part when it changes).
 *
 * A merged mesh is the same triangles in the same places with the same
 * materials, so it draws the same picture. (Its corners are placed by the
 * computer instead of by the graphics chip, which can round the last digit
 * of a position differently: at most a pixel's edge here and there, by a level.)
 *
 * New objects take an id from Math.random in Three.js; everything here is made
 * quietly, so a seeded run sees the same random numbers as before.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { quietly } from './colors';

const tmp = new THREE.Matrix4();
const inverse = new THREE.Matrix4();

/** What a geometry carries, so only alike ones are merged together. */
function signature(g: THREE.BufferGeometry): string {
  const names = Object.keys(g.attributes).sort();
  return `${g.index ? 'i' : 'n'}:${names.map((n) => `${n}${g.attributes[n].itemSize}`).join(',')}:${Object.keys(g.morphAttributes).length}`;
}

export class Batch {
  private merged: THREE.Mesh[] = [];
  private on = false;

  /**
   * @param parent the parent the merged meshes hang from (everything is placed relative to it)
   * @param members the meshes to merge; each must keep its place relative to `parent` while merged
   */
  constructor(private parent: THREE.Object3D, members: THREE.Mesh[]) {
    this.members = Batch.mergeable(members);
    this.build();
  }

  private members: THREE.Mesh[];

  /**
   * Only meshes that share a material with another are worth merging; a mesh alone in its material is
   * left exactly as it is. See-through meshes are left too: each is sorted and blended on its own.
   */
  private static mergeable(members: THREE.Mesh[]): THREE.Mesh[] {
    const count = new Map<THREE.Material, number>();
    const opaque = members.filter((m) => !(m.material as THREE.Material).transparent);
    for (const m of opaque) count.set(m.material as THREE.Material, (count.get(m.material as THREE.Material) ?? 0) + 1);
    return opaque.filter((m) => count.get(m.material as THREE.Material)! > 1);
  }

  /** Merge the members as they stand now. */
  private build(): void {
    quietly(() => {
      this.parent.updateMatrixWorld(true);
      inverse.copy(this.parent.matrixWorld).invert();
      const groups = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[] }>();
      for (const mesh of this.members) {
        const material = mesh.material as THREE.Material;
        const key = `${material.uuid}|${signature(mesh.geometry)}`;
        let group = groups.get(key);
        if (!group) groups.set(key, (group = { material, geos: [] }));
        // The part's place relative to the parent, baked into a copy of its geometry.
        tmp.multiplyMatrices(inverse, mesh.matrixWorld);
        // (copied into a plain geometry: `clone` builds a default cylinder, sphere or box through the shape's own
        // constructor first, then copies over it, most of a bike's build; question 706. The same arrays.)
        const geo = new THREE.BufferGeometry().copy(mesh.geometry);
        geo.applyMatrix4(tmp);
        // A mirrored part's triangles turn the other way round once baked in: put them back,
        // so the front of each face is still its front (which side is lit, which is culled).
        if (tmp.determinant() < 0) {
          const index = geo.index;
          if (index) {
            for (let i = 0; i < index.count; i += 3) {
              const b = index.getX(i + 1);
              index.setX(i + 1, index.getX(i + 2));
              index.setX(i + 2, b);
            }
          } else {
            for (const name of Object.keys(geo.attributes)) {
              const a = geo.attributes[name];
              for (let i = 0; i < a.count; i += 3) {
                for (let c = 0; c < a.itemSize; c++) {
                  const t = a.getComponent(i + 1, c);
                  a.setComponent(i + 1, c, a.getComponent(i + 2, c));
                  a.setComponent(i + 2, c, t);
                }
              }
            }
          }
        }
        group.geos.push(geo);
      }
      for (const { material, geos } of groups.values()) {
        const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
        if (geos.length > 1) geos.forEach((g) => g.dispose());
        if (!geo) continue;
        const mesh = new THREE.Mesh(geo, material);
        mesh.matrixAutoUpdate = false;
        mesh.visible = this.on;
        // (so the pause screen's detail pass can find the parts behind a merged mesh: src/render/closeDetail.ts)
        mesh.userData.batch = this;
        this.parent.add(mesh);
        this.merged.push(mesh);
      }
    });
  }

  /** Draw the merged meshes (true) or the parts (false). The parts' own visibility is left to the caller when shown. */
  show(merged: boolean): void {
    this.on = merged;
    for (const m of this.merged) m.visible = merged;
    if (merged) for (const m of this.members) m.visible = false;
  }

  /** The parts merged (read only; the pause screen's detail pass refines them, then calls `rebuild`). */
  get parts(): readonly THREE.Mesh[] {
    return this.members;
  }

  get showing(): boolean {
    return this.on;
  }

  /** Merge again from new members (the old merged meshes are freed). */
  rebuild(members: THREE.Mesh[]): void {
    this.dispose();
    this.members = Batch.mergeable(members);
    this.build();
    this.show(this.on);
  }

  dispose(): void {
    for (const m of this.merged) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    this.merged = [];
  }
}

/** The meshes under `root` (itself included), not looking inside any of `skip`. */
export function meshesUnder(root: THREE.Object3D, skip: readonly THREE.Object3D[] = []): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D) => {
    if (skip.includes(o)) return;
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
    for (const c of o.children) visit(c);
  };
  visit(root);
  return out;
}
