/**
 * Crystal trees, drawn (Ed, 2026-12-12, question 617): the shape and growth plan are in crystalTree.ts. One material for
 * every tree, made once (Ed's rule: no shaders compiled in play), a thin-film glass:
 *
 * - **Dichroic colour**: each facet's colour comes from a thin-film interference phase that shifts with the angle it is
 *   seen at (a film of `film` cycles, refracted at `ior`), looked up round a ring of four of the palette's colours; the
 *   colour it reflects is strongest at a glancing angle, the colour it lets through (the ring's opposite) face on.
 * - **Bright edges**: the facets' edges glow, a constant width on screen.
 * - **Some transparency**: light is added; `body` darkens what is behind a little, so it reads as glass, not a ghost.
 * - **Blooming tips**: the crystal points glow most at their ends, above the bloom's threshold in the game.
 * - The sky is reflected in it as a two-colour gradient (no environment map).
 *
 * Each tree sets its own `grow` and `fade` in its mesh's onBeforeRender, so one program draws them all.
 */
import { levelsText } from '../levelsOn';
import * as THREE from 'three';
import type { Palette } from './palettes';
import { buildTree, type TreeOptions, type TreeShape } from './crystalTree';

export interface GlassKnobs {
  /** the film's thickness, in cycles of the colour ring face on */
  film: number;
  /** the film's refractive index: higher shifts the colour less with the angle */
  ior: number;
  /** how far each facet's own colour is moved round the ring */
  facetShift: number;
  /** brightness of the reflected colour */
  reflect: number;
  /** brightness of the colour let through, face on */
  through: number;
  /** the edges' brightness and width (pixels) */
  edge: number;
  edgeWidth: number;
  /** how much it darkens what is behind it (0: added light only) */
  body: number;
  /** the crystal points' glow */
  tipGlow: number;
  /** the growing tip of each branch glows as it pushes out */
  growGlow: number;
  /** how fast the colours drift round the ring, cycles a second */
  drift: number;
  /** everything, multiplied */
  bright: number;
}

export const GLASS_DEFAULTS: GlassKnobs = {
  // Ed's settings on the test page, 2026-12-12, then set again seeing them in hyperspace (index, reflected, let through,
  // tip glow, growing glow, brightness)
  film: 3.2,
  ior: 1.19,
  facetShift: 0.97,
  reflect: 0.39,
  through: 0.23,
  edge: 1.84,
  edgeWidth: 0.3,
  body: 0.4,
  tipGlow: 0.95,
  growGlow: 1.35,
  drift: 0.3,
  bright: 0.54,
};

export type ColourRing = 'palette' | 'spectral' | 'neon';
export const COLOUR_RINGS: ColourRing[] = ['palette', 'spectral', 'neon'];

/** The four colours a tree's film runs round, from the palette. */
export function ringColours(p: Palette, ring: ColourRing): string[] {
  if (ring === 'spectral') return ['#20e8ff', '#ff2fd0', '#ffd23a', '#3a6bff'];
  if (ring === 'neon') return [p.neon[0], p.edge[1], p.hazard, p.neon[4] ?? p.neon[1]];
  const s = p.primes;
  return [s[0], s[Math.floor(s.length / 3)], s[Math.floor((2 * s.length) / 3)], s[s.length - 1]];
}

const VERT = /* glsl */ `
uniform float uGrow;
uniform float uGrowGlow;
attribute vec3 aBase;
attribute vec4 aDir;
attribute vec4 aWhen;
attribute vec3 aBary;
attribute float aFacet;
varying vec3 vWorld;
varying vec3 vBary;
varying float vGlow;
varying float vFacet;
varying float vDepth;
//@levels
varying float vUp;
//@end
void main() {
  float t0 = aWhen.x;
  float t1 = aWhen.y;
  float s = clamp((uGrow - t0) / max(t1 - t0, 1e-4), 0.0, 1.0);
  float th = mix(aWhen.z, 1.0, clamp((uGrow - t0) / max(1.0 - t0, 1e-4), 0.0, 1.0));
  vec3 radial = position - aBase - aDir.xyz * aDir.w;
  float born = smoothstep(0.0, 0.08, s);
  vec3 p = aBase + aDir.xyz * (aDir.w * s) + radial * (th * born);
  // A branch still pushing out glows at its growing end.
  vGlow = aWhen.w + uGrowGlow * (1.0 - s) * born * step(0.001, aDir.w);
  //@levels
  vUp = p.y;
  //@end
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  // (named as three.js names it, so the game's bend and hyperspace's twist, bend.ts, find it and follow the ribbon)
  vec4 mvPosition = viewMatrix * wp;
  vDepth = -mvPosition.z;
  vBary = aBary;
  vFacet = aFacet;
  gl_Position = projectionMatrix * mvPosition;
}`;

const FRAG = /* glsl */ `
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uSkyTop;
uniform vec3 uSkyLow;
uniform float uFilm;
uniform float uFilmShift;
uniform float uIor;
uniform float uFacetShift;
uniform float uReflect;
uniform float uThrough;
uniform float uEdge;
uniform float uEdgeWidth;
uniform float uBody;
uniform float uTipGlow;
uniform float uDrift;
uniform float uBright;
uniform float uTime;
uniform float uFade;
uniform float uFogNear;
uniform float uFogFar;
uniform float uMute;
uniform float uHazard;
uniform float uHazardBloom;
uniform float uFlash;
uniform float uDim;
uniform float uTips;
uniform vec3 uFlashCol;
uniform vec3 uHazardCol;
varying vec3 vWorld;
varying vec3 vBary;
varying float vGlow;
varying float vFacet;
varying float vDepth;
//@levels
varying float vUp;
uniform float uFoot;
uniform float uSunk;
uniform vec3 uGround;
//@end
vec3 ring(float x) {
  x = fract(x) * 4.0;
  float f = smoothstep(0.0, 1.0, fract(x));
  if (x < 1.0) return mix(uC0, uC1, f);
  if (x < 2.0) return mix(uC1, uC2, f);
  if (x < 3.0) return mix(uC2, uC3, f);
  return mix(uC3, uC0, f);
}
void main() {
  //@levels
  if (vUp < -uSunk) discard;
  //@end
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 v = normalize(cameraPosition - vWorld);
  if (dot(n, v) < 0.0) n = -n;
  float c = clamp(dot(n, v), 0.0, 1.0);
  float sinT2 = (1.0 - c * c) / (uIor * uIor);
  float cosT = sqrt(max(0.0, 1.0 - sinT2));
  float phase = (uFilm + uFilmShift) * cosT + vFacet * uFacetShift + uTime * uDrift;
  vec3 refl = ring(phase);
  vec3 thru = ring(phase + 0.5);
  float fres = pow(1.0 - c, 3.0);
  vec3 r = reflect(-v, n);
  vec3 sky = mix(uSkyLow, uSkyTop, clamp(r.y * 0.5 + 0.5, 0.0, 1.0));
  // Face on, the colour it lets through; towards a glancing angle, the colour it reflects. Mixed, not added: the two
  // are opposite round the ring and would add up to white.
  float k = smoothstep(0.1, 0.8, 1.0 - c);
  vec3 col = mix(thru * uThrough, refl * uReflect * (0.7 + sky) * (0.6 + 1.2 * fres), k);
  vec3 w = fwidth(vBary) * uEdgeWidth;
  vec3 a = smoothstep(vec3(0.0), w, vBary);
  float edge = 1.0 - min(min(a.x, a.y), a.z);
  // A facet only a few pixels across would be all edge: its edges fade as it shrinks on screen.
  vec3 fw = fwidth(vBary);
  edge *= smoothstep(0.4, 0.1, max(fw.x, max(fw.y, fw.z)));
  col += edge * uEdge * mix(refl, vec3(1.0), 0.2);
  // The points glow in their colour, white only at the very end.
  col += vGlow * uTipGlow * uTips * mix(refl, vec3(1.0), 0.6 * vGlow * vGlow);
  //@levels
  // Darkened towards the ground's own colour over its lowest uFoot metres, in five flat steps (Ed, 2026-12-23, question 731);
  // under the hazard colour below, which stays as bright all the way down.
  if (uFoot > 0.0) col = mix(uGround, col, 0.12 + 0.88 * clamp(ceil(max(vUp, 0.001) / uFoot * 5.0) / 5.0, 0.0, 1.0));
  //@end
  float fog = 1.0 - smoothstep(uFogNear, uFogFar, vDepth);
  // A tree you will ride into lights up in the hazard colour, as a pole does (Ed, 2026-12-12: "make trees you're going
  // to collide with light up in the hazard colour, like poles do"): its glass, edges brightest, and a glow of it.
  col = mix(col, uHazardCol * (0.8 + 1.6 * edge + 0.8 * fres), uHazard * 0.85) + uHazardCol * (uHazard * 0.25);
  // Muted (the roots): greyer and dimmer, the points hardly glowing.
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(lum), uMute * 0.65) * (1.0 - uMute * 0.6);
  float seen = fog * uFade;
  // (uDim: a tree off the road drawn as backdrop, its light cut down: ?treedim=, Ed's clutter pass, 2026-12-13)
  gl_FragColor = vec4(col * uBright * seen * uDim, uBody * seen * (0.4 + 0.6 * fres));
  // Lit, it blooms: its hazard colour carried past the bloom's threshold, after the glass's dimming (Ed, 2026-12-13: "make
  // obstacle trees bloom when they light up"); and the transition's flash, a pulse of light into the bloom, brightest
  // at its edges (Ed: "a transition moment when you go from mountains to starfield where the trees flash").
  gl_FragColor.rgb += (uHazardCol * (uHazard * uHazardBloom) + uFlashCol * (uFlash * (0.6 + 0.8 * edge + 0.6 * fres))) * seen;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The one material every tree is drawn with; set its colours with setColours. */
export function makeCrystalMaterial(): THREE.ShaderMaterial {
  const u = (v: unknown) => ({ value: v });
  const m = new THREE.ShaderMaterial({
    name: 'crystal-glass',
    vertexShader: levelsText(VERT),
    fragmentShader: levelsText(FRAG),
    uniforms: {
      uFoot: u(0), uSunk: u(100), uGround: u(new THREE.Color(0)), uGrow: u(1), uFade: u(1), uDim: u(1), uTips: u(1), uMute: u(0), uFilmShift: u(0), uHazard: u(0), uHazardCol: u(new THREE.Color(0x00ffe0)), uHazardBloom: u(0), uFlash: u(0), uFlashCol: u(new THREE.Color(1, 1, 1)), uTime: u(0), uGrowGlow: u(GLASS_DEFAULTS.growGlow),
      uC0: u(new THREE.Color()), uC1: u(new THREE.Color()), uC2: u(new THREE.Color()), uC3: u(new THREE.Color()),
      uSkyTop: u(new THREE.Color(0x1a1430)), uSkyLow: u(new THREE.Color(0x4e1c2c)),
      uFilm: u(0), uIor: u(0), uFacetShift: u(0), uReflect: u(0), uThrough: u(0), uEdge: u(0), uEdgeWidth: u(0), uBody: u(0),
      uTipGlow: u(0), uDrift: u(0), uBright: u(0), uFogNear: u(1e5), uFogFar: u(2e5),
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  // Light added and a little darkening: the same in either order near enough, so one pass for both sides.
  m.forceSinglePass = true;
  setGlass(m, GLASS_DEFAULTS);
  return m;
}

export function setGlass(m: THREE.ShaderMaterial, g: GlassKnobs): void {
  const u = m.uniforms;
  u.uFilm.value = g.film;
  u.uIor.value = g.ior;
  u.uFacetShift.value = g.facetShift;
  u.uReflect.value = g.reflect;
  u.uThrough.value = g.through;
  u.uEdge.value = g.edge;
  u.uEdgeWidth.value = g.edgeWidth;
  u.uBody.value = g.body;
  u.uTipGlow.value = g.tipGlow;
  u.uGrowGlow.value = g.growGlow;
  u.uDrift.value = g.drift;
  u.uBright.value = g.bright;
}

/** The film's four colours and the two of the sky it reflects, linear, for glass that follows the live palette. */
export function setLiveColours(m: THREE.ShaderMaterial, six: readonly (readonly [number, number, number])[]): void {
  ['uC0', 'uC1', 'uC2', 'uC3', 'uSkyTop', 'uSkyLow'].forEach((u, i) => { (m.uniforms[u].value as THREE.Color).setRGB(...six[i]); });
}

export function setColours(m: THREE.ShaderMaterial, colours: string[], skyTop: string, skyLow: string): void {
  // Each colour at full strength (its brightest channel at 1), so the film's colours are as vivid as coloured glass and
  // a palette's dark first prime counts as much as its bright last.
  colours.forEach((c, i) => {
    const col = (m.uniforms[`uC${i}`].value as THREE.Color).set(c);
    col.multiplyScalar(1 / Math.max(1e-3, col.r, col.g, col.b));
  });
  (m.uniforms.uSkyTop.value as THREE.Color).set(skyTop);
  (m.uniforms.uSkyLow.value as THREE.Color).set(skyLow);
}

/** A tree's geometry, from its shape. */
export function treeGeometry(s: TreeShape): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  g.setAttribute('aBase', new THREE.BufferAttribute(s.base, 3));
  g.setAttribute('aDir', new THREE.BufferAttribute(s.dir, 4));
  g.setAttribute('aWhen', new THREE.BufferAttribute(s.when, 4));
  g.setAttribute('aBary', new THREE.BufferAttribute(s.bary, 3));
  g.setAttribute('aFacet', new THREE.BufferAttribute(s.facet, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, s.top / 2, 0), Math.hypot(s.top / 2, s.reach) + 1);
  return g;
}

export interface RootOptions {
  levels: number;
  /** metres down to the deepest root, roughly */
  depth: number;
  width: number;
  spread: number;
  /** 0 (as bright as the tree) to 1 (grey and dim) */
  mute: number;
  /** how far ahead of the tree they grow: 0 with it, 0.3 their growth a third done when the tree's starts */
  lead: number;
}

/** The same glass and growth uniforms for the playground and the streamed grove. */
export class CrystalMesh {
  readonly mesh: THREE.Mesh;
  grow = 0;
  fade = 1;
  mute = 0;
  /** 0 to 1: how far it is lit in the hazard colour (a tree in a lane you are in) */
  hazard = 0;
  /** this tree's film, as a shift from the material's (each tree its own colours) */
  filmShift = 0;
  /** the transition's flash on it now: 0 none, its peak at groveGlass.flash */
  flash = 0;
  /** its light, times this (1 as it is; a tree off the road as backdrop: grove.ts groveDim), and its points' glow likewise */
  dim = 1;
  tips = 1;
  /** on hyperspace's levels: how far up from the ground it is dimmed towards its colour, metres (0 not at all), and how far under the surface it is drawn */
  foot = 0;
  sunk = 100;
  constructor(material: THREE.ShaderMaterial, geometry: THREE.BufferGeometry) {
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.renderOrder = 2;
    this.mesh.onBeforeRender = (_r, _s, _c, _g, mat) => this.uniforms(mat as THREE.ShaderMaterial, this.grow, this.mute, this.hazard);
  }
  protected uniforms(m: THREE.ShaderMaterial, grow: number, mute: number, hazard: number): void {
    m.uniforms.uHazard.value = hazard;
    m.uniforms.uGrow.value = grow;
    m.uniforms.uFade.value = this.fade;
    m.uniforms.uMute.value = mute;
    m.uniforms.uFilmShift.value = this.filmShift;
    m.uniforms.uFlash.value = this.flash;
    m.uniforms.uDim.value = this.dim;
    m.uniforms.uTips.value = this.tips;
    m.uniforms.uFoot.value = this.foot;
    m.uniforms.uSunk.value = this.sunk;
    m.uniformsNeedUpdate = true;
  }
}

/** The standalone crystal playground still lets the player grow roots. */
export class CrystalTree extends CrystalMesh {
  readonly shape: TreeShape;
  readonly roots: THREE.Mesh | null = null;
  readonly rootShape: TreeShape | null = null;
  rootMute = 0.6;
  rootLead = 0.15;
  constructor(material: THREE.ShaderMaterial, options: TreeOptions, roots?: RootOptions) {
    const shape = buildTree(options);
    super(material, treeGeometry(shape));
    this.shape = shape;
    if (roots && roots.levels > 0) {
      this.rootMute = roots.mute;
      this.rootLead = roots.lead;
      this.rootShape = buildTree({
        ...options, seed: options.seed ^ 0x2f6b, levels: roots.levels, height: roots.depth, width: roots.width, spread: roots.spread,
        crystals: 0, lift: -0.25, stem: 0.3, shrink: 0.82, bushy: 0.6, girth: ((options.girth ?? 0.05) * options.height) / Math.max(1, roots.depth), down: true,
      });
      this.roots = new THREE.Mesh(treeGeometry(this.rootShape), material);
      this.roots.geometry.boundingSphere!.center.y *= -1;
      // Drawn before the ground, which is drawn over them: seen through it, under the surface.
      this.roots.renderOrder = 0;
      this.roots.onBeforeRender = (_r, _s, _c, _g, mat) => {
        const g = Math.min(1, (this.grow + this.rootLead) / (1 + this.rootLead));
        this.uniforms(mat as THREE.ShaderMaterial, g, this.rootMute, 0);
      };
      this.mesh.add(this.roots);
    }
  }
  /** triangles, tree and roots */
  get triangles(): number {
    return (this.shape.vertices + (this.rootShape?.vertices ?? 0)) / 3;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    this.roots?.geometry.dispose();
  }
}
