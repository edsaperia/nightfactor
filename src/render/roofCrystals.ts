/**
 * Crystals hanging from the caves' roofs (Ed, 2026-12-22: "(decorative) crystals will also grow from cavern ceilings"): the
 * grove's glass (crystals.ts), quieter, in the palette's own colours and none of them near the hazard's red, for nothing that hangs
 * there is ever hit. One shape in many places, turned and sized, so all of them are one draw call.
 */
import * as THREE from 'three';
import { keepUntwisted } from './bend';
import { tame, type RGB } from './caveColours';
import { currentPalette, liveColorVersion, quietly } from './colors';
import { buildTree } from './crystalTree';
import { GLASS_DEFAULTS, makeCrystalMaterial, ringColours, setColours, setGlass, treeGeometry } from './crystals';

/** the most up at once */
const MOST = 72;
/** metres long the shape is, its points down, at size 1 */
export const ROOF_CRYSTAL = 9.4;

export interface RoofCrystal { x: number; y: number; z: number; turn: number; size: number }

/** a screen colour, kept off red */
const unred = (hex: string): string => { const c = new THREE.Color(hex), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; const [r, g, b] = tame([c.r, c.g, c.b] as RGB, Math.min(0.3, l)); return `#${new THREE.Color(r, g, b).getHexString()}`; };

export class RoofCrystals {
  readonly mesh: THREE.InstancedMesh;
  readonly material: THREE.ShaderMaterial;
  private coloured = -1;
  private time = 0;

  constructor() {
    const m = (this.material = quietly(makeCrystalMaterial));
    m.name = 'roof-crystals';
    m.vertexShader = m.vertexShader.replace('modelMatrix * vec4(p, 1.0)', 'modelMatrix * instanceMatrix * vec4(p, 1.0)');
    setGlass(m, { ...GLASS_DEFAULTS, ior: 1.61, facetShift: 0.5, reflect: 0.35, through: 0.3, edge: 0.2, body: 0.59, tipGlow: 0.25, growGlow: 0, drift: 0.05, bright: 0.42 });
    const u = m.uniforms;
    u.uFogNear.value = 350;
    u.uFogFar.value = 850;
    u.uDim.value = 0.7;
    u.uTips.value = 0.3;
    keepUntwisted(m);
    const shape = treeGeometry(buildTree({ seed: 72, levels: 1, height: 7.5, cluster: 4.4, lanes: 3, down: true }));
    this.mesh = quietly(() => new THREE.InstancedMesh(shape, m, MOST));
    this.mesh.name = 'roof crystals';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1.15;
    this.mesh.count = 0;
  }

  /** Those near, in the caves' own space (the mesh is moved with the rock); `ox`, `oz` what the places are measured from. */
  set(at: readonly RoofCrystal[], ox: number, oz: number): void {
    const o = new THREE.Object3D();
    this.mesh.position.set(ox, 0, oz);
    this.mesh.count = Math.min(MOST, at.length);
    for (let i = 0; i < this.mesh.count; i++) {
      const c = at[i];
      o.position.set(c.x - ox, c.y, c.z - oz);
      o.rotation.set(0, c.turn, 0);
      o.scale.setScalar(c.size);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  frame(dt: number, fade: number): void {
    this.time += dt;
    this.material.uniforms.uTime.value = this.time;
    this.material.uniforms.uFade.value = fade;
    if (this.coloured === liveColorVersion()) return;
    this.coloured = liveColorVersion();
    const p = currentPalette();
    setColours(this.material, ringColours(p, 'palette').map(unred), unred(p.sky[3]), unred(p.sky[4]));
  }
}
