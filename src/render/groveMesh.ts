import * as THREE from 'three';
import { letGo } from '../letGo';
import type { GroveShape } from './crystalTree';
import { CrystalMesh } from './crystals';

/** A reusable slot. Submit the six arrays in the worker reply task, never on first visibility.
 * GLBufferAttribute lets Three use the existing VBOs without keeping a CPU copy of every tree. */
export class GroveMesh extends CrystalMesh {
  private readonly buffers = new Map<string, THREE.GLBufferAttribute>();
  private capacity = 0;
  private farStart = 0;
  private counts: number[] = [];

  constructor(material: THREE.ShaderMaterial, private gl: WebGLRenderingContext) {
    super(material, new THREE.BufferGeometry());
  }

  upload(s: GroveShape): void {
    const gl = this.gl;
    const geo = this.mesh.geometry;
    const grow = this.capacity < s.vertices;
    if (grow) this.capacity = Math.ceil(s.vertices / 512) * 512;
    const put = (name: string, data: Float32Array, size: number) => {
      let a = this.buffers.get(name);
      if (!a) {
        a = new THREE.GLBufferAttribute(gl.createBuffer()!, gl.FLOAT, size, 4, s.vertices);
        this.buffers.set(name, a);
        // Three supports GLBufferAttribute, but BufferGeometry defaults to CPU-backed attributes.
        geo.setAttribute(name, a as unknown as THREE.BufferAttribute);
      }
      a.count = s.vertices;
      gl.bindBuffer(gl.ARRAY_BUFFER, a.buffer);
      if (grow) gl.bufferData(gl.ARRAY_BUFFER, this.capacity * size * 4, gl.DYNAMIC_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    };
    put('position', s.position, 3);
    put('aBase', s.base, 3);
    put('aDir', s.dir, 4);
    put('aWhen', s.when, 4);
    put('aBary', s.bary, 3);
    put('aFacet', s.facet, 1);
    // (on the card, and read nowhere else)
    letGo(s.position, s.base, s.dir, s.when, s.bary, s.facet);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, s.top / 2, 0), Math.hypot(s.top / 2, s.reach) + 1);
    this.farStart = s.farStart;
    this.counts = s.counts;
    this.hazard = 0;
    this.mesh.visible = false;
  }

  setGrowth(g: number): void {
    this.grow = g;
    const geo = this.mesh.geometry;
    if (g < 0.2) geo.setDrawRange(this.farStart, geo.attributes.position.count - this.farStart);
    else geo.setDrawRange(0, this.counts[Math.min(this.counts.length - 1, Math.floor(g * this.counts.length))]);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    // A culled tree might never have reached Three's geometry registry.
    for (const a of this.buffers.values()) if (this.gl.isBuffer(a.buffer)) this.gl.deleteBuffer(a.buffer);
    this.buffers.clear();
  }
}
