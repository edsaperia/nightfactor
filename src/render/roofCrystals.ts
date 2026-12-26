/**
 * Crystals hanging from the caves' roofs (Ed, 2026-12-22: "(decorative) crystals will also grow from cavern ceilings"): the
 * grove's glass (crystals.ts), quieter, in the palette's own colours and none of them near the hazard's red, for nothing that hangs
 * there is ever hit. One shape in many places, turned and sized, so all of them are one draw call.
 */
import * as THREE from 'three';
import { keepUntwisted } from './bend';
import { liveColorVersion, paletteBlend, primeColor, quietly } from './colors';
import { buildTree } from './crystalTree';
import { GLASS_DEFAULTS, makeCrystalMaterial, setGlass, treeGeometry } from './crystals';

/** the most up at once */
const MOST = 72;
/** metres long the shape is, its points down, at size 1 */
export const ROOF_CRYSTAL = 9.4;
/** metres from its middle to the feet furthest out, across it and through it, at size 1 */
export const ROOF_FEET: readonly [number, number] = [3.3, 1.8];

export interface RoofCrystal { x: number; y: number; z: number; turn: number; size: number }

/** the primes its ring of colours is taken from: the palette's first, and a third, two thirds and all of the way through its twelve (crystals.ts ringColours) */
const RING = [2, 11, 23, 37] as const;
/** the least green or blue there is to a colour's red: under it a red reads as the hazard (caveColours.ts redness 0.14) */
const OFF_RED = 0.72;
/**
 * A colour kept off red, and no brighter than 0.3 (luminance): what green and blue it has is raised alike until the more of them is enough.
 * (Not turned towards a set colour, as the rock's are: an orange at the limit went across to pink at one step.)
 */
function unred(c: THREE.Color): THREE.Color {
  const more = Math.max(c.g, c.b), up = more < OFF_RED * c.r ? (OFF_RED * c.r) / Math.max(1e-6, more) : 1, was = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  c.g *= up;
  c.b *= up;
  return c.multiplyScalar(Math.min(0.3, was) / Math.max(1e-6, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b));
}
/** Its glass's colours from the palettes as they are now, part way from one to the next: they drift with them, and never jump. */
export function roofColours(u: Record<string, THREE.IUniform>): void {
  RING.forEach((p, i) => { const c = unred(primeColor(p)); (u[`uC${i}`].value as THREE.Color).copy(c).multiplyScalar(1 / Math.max(1e-3, c.r, c.g, c.b)); });
  const { from, to, w } = paletteBlend(), sky = (i: number) => unred(new THREE.Color(from.sky[i]).lerp(new THREE.Color(to.sky[i]), w));
  (u.uSkyTop.value as THREE.Color).copy(sky(3));
  (u.uSkyLow.value as THREE.Color).copy(sky(4));
}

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
    roofColours(this.material.uniforms);
  }
}
