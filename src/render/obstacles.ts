/**
 * Everything in the road, the debris of a cyberpunk city in decline. What a
 * thing is tells you its prime: a battered holo-cone is 2, a dead drone on a
 * rubbish heap 3, a leaking power cell 5, and so on up through a street-food
 * cart, wrecked taxis, rusting freight pods and a derelict robo-bus to an
 * abandoned crane, a derelict walker mech, a decommissioned rocket and the
 * decaying mega-spires. Enemy riders are the exception: they ride the bike
 * that belongs to their prime.
 *
 * The models are in `obstacleModels.ts`, built once per kind and shared. They
 * keep their natural materials, rusting and tagged with graffiti; their accent
 * lights, like the hologram number above each, take the prime's colour from
 * the current palette, and many of their lights are failing or dying. Visuals are pooled and reused, and a handful of real
 * lights follow whatever is nearest.
 */
import * as THREE from 'three';
import { kindForLevel, OBSTACLE_SCALE, OBSTACLE_SHAPE, stackHeight, type Obstacle, type ObstacleKind } from '../sim/sim';
import { makeRng, range } from '../sim/rng';
import { bikeDetail, bikeEnvironment, generateBike, wornTexture, type Bike } from './bike';
import { currentPalette, paletteVersion, primeColor, primeTier } from './colors';
import { makeLabel, setHologram } from './labels';
import { modelFor, SLOTS, TAG_COLS, TAG_ROWS, type Model, type Slot } from './obstacleModels';
import { cjkWorks } from './signs';
import { makeGroundGlow } from './world';

const REAL_LIGHTS = 3;
/** How brightly the prime-coloured accents burn (above 1, so the bloom catches them). */
const ACCENT = 3;

const NAMES: Record<ObstacleKind, string> = {
  cone: 'battered holo-cone', tyres: 'dead drone on a rubbish heap', barrel: 'leaking power cell', barrier: 'scrap barricade',
  skip: 'street-food cart', car: 'burning hover-taxi', van: 'stripped delivery pod', container: 'rusting freight pod',
  bus: 'derelict robo-bus', tanker: 'leaking tanker', transporter: 'scrap transporter', stack: 'squatted freight pods',
  crane: 'abandoned crane', mech: 'derelict walker mech', billboard: 'dying holo-billboard', rocket: 'decommissioned rocket',
  spire: 'decaying mega-spire', rider: 'enemy rider',
};

/** What stands for a prime, in words (for the garage). */
export function obstacleName(level: number): string {
  const kind = kindForLevel(level);
  return kind === 'stack' ? `${stackHeight(level)} ${NAMES.stack}` : NAMES[kind];
}

/** The colour a smashed obstacle breaks into: chunks of whatever it was made of. */
export function obstacleDebris(o: Obstacle): THREE.Color | null {
  return o.kind === 'rider' ? null : modelFor(o.kind, o.level).debris;
}

const flameVertex = /* glsl */ `
  attribute float aSeed;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vUv = uv;
    vSeed = aSeed;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const flameFragment = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vSeed;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }

  void main() {
    float seed = uSeed + vSeed;
    float y = vUv.y;
    float x = (vUv.x - 0.5) * 2.0;
    float n = fbm(vec2(vUv.x * 3.0 + seed, y * 2.6 - uTime * 2.4));
    float sway = (fbm(vec2(seed * 3.1, y * 1.5 - uTime * 1.3)) - 0.5) * 0.9 * y;
    float width = mix(0.95, 0.1, pow(y, 1.1));
    float body = 1.0 - smoothstep(width * 0.35, width, abs(x + sway));
    float heat = body * (n * 1.5 + 0.25) * (1.0 - y * 0.85);
    heat = smoothstep(0.1, 0.75, heat * 1.5);
    vec3 col = mix(uColor * 0.5, mix(uColor, vec3(1.0), 0.12), heat);
    col += vec3(0.2) * smoothstep(0.85, 1.0, heat) * (1.0 - y);
    gl_FragColor = vec4(col * heat * 0.8, heat);
  }
`;

interface Visual {
  kind: ObstacleKind;
  group: THREE.Group;
  label: THREE.Sprite;
  glow: THREE.Sprite;
  pool: THREE.Mesh;
  /** the model's parts, one mesh per material; stacks and spires swap geometry with their number */
  parts: Partial<Record<Slot, THREE.Mesh>>;
  flame: THREE.Mesh | null;
  model: Model | null;
  phase: number;
  level: number;
  /** whether its number is currently shown as a threat (null: not yet decided) */
  danger: boolean | null;
  /** riders only */
  bike: Bike | null;
  bikeHolder: THREE.Group | null;
  arrow: THREE.Sprite | null;
  lastLane: number;
  lean: number;
}

function makeArrowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffb020';
  g.shadowColor = '#ff8000';
  g.shadowBlur = 12;
  for (const x of [20, 56]) {
    g.beginPath();
    g.moveTo(x, 24);
    g.lineTo(x + 44, 64);
    g.lineTo(x, 104);
    g.lineTo(x + 14, 64);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SIGN_FONT = `'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', 'Heiti SC', sans-serif`;

/**
 * The billboard tower's sign: "Riemann's revenge" in Chinese, top to bottom, in
 * the palette's neon. Where the device has no Chinese font, made-up glyphs.
 */
function makeSignTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 576;
  const g = c.getContext('2d')!;
  const neon = currentPalette().neon;
  g.fillStyle = '#07050d';
  g.fillRect(0, 0, 128, 576);
  g.strokeStyle = neon[0];
  g.shadowColor = neon[0];
  g.shadowBlur = 14;
  g.lineWidth = 6;
  g.strokeRect(9, 9, 110, 558);
  g.shadowColor = neon[neon.length - 1];
  g.fillStyle = '#fff6ee';
  g.strokeStyle = '#fff6ee';
  const chars = ['黎', '曼', '复', '仇'];
  if (cjkWorks()) {
    g.font = `700 96px ${SIGN_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    chars.forEach((ch, i) => g.fillText(ch, 64, 82 + i * 136));
  } else {
    const r = makeRng(31337);
    g.lineWidth = 10;
    g.lineCap = 'square';
    for (let i = 0; i < 4; i++) {
      const top = 40 + i * 136;
      for (let k = 0; k < 5; k++) {
        const x1 = Math.floor(range(r, 0, 3));
        const y1 = Math.floor(range(r, 0, 3));
        const across = range(r, 0, 1) < 0.5;
        g.beginPath();
        g.moveTo(26 + x1 * 38, top + y1 * 36);
        g.lineTo(26 + (across ? Math.floor(range(r, 0, 3)) : x1) * 38, top + (across ? y1 : Math.floor(range(r, 0, 3))) * 36);
        g.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Graffiti: tags sprayed in the palette's neon, outlined, dripping, a few in
 * Chinese. One atlas, `TAG_COLS` by `TAG_ROWS`, shared by every model.
 */
function makeTagTexture(): THREE.Texture {
  const cell = 128;
  const c = document.createElement('canvas');
  c.width = cell * TAG_COLS;
  c.height = cell * TAG_ROWS;
  const g = c.getContext('2d')!;
  const r = makeRng(5150);
  const neon = currentPalette().neon;
  const inks = [...neon, '#e8e4dc', '#d0d0c8'];
  const words = ['反', '乱', '黑', '死'];
  for (let i = 0; i < TAG_COLS * TAG_ROWS; i++) {
    const x0 = (i % TAG_COLS) * cell;
    const y0 = Math.floor(i / TAG_COLS) * cell;
    const ink = inks[Math.floor(range(r, 0, inks.length))];
    g.save();
    g.beginPath();
    g.rect(x0, y0, cell, cell);
    g.clip();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if ((i === 2 || i === 6) && cjkWorks()) {
      g.font = `900 ${cell * 0.78}px ${SIGN_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const ch = words[i === 2 ? 0 : 1];
      g.lineWidth = 12;
      g.strokeStyle = '#08070a';
      g.strokeText(ch, x0 + cell / 2, y0 + cell / 2);
      g.fillStyle = ink;
      g.fillText(ch, x0 + cell / 2, y0 + cell / 2);
    } else {
      // A looping scrawl: the same path stroked dark and wide, then in colour, then a pale highlight.
      const pts: [number, number][] = [];
      let x = x0 + range(r, 10, 30);
      let y = y0 + cell * range(r, 0.35, 0.65);
      for (let k = 0; k < 8; k++) {
        pts.push([x, y]);
        x += range(r, 8, 15);
        y = y0 + cell * range(r, 0.22, 0.78);
      }
      const path = () => {
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length - 1; k++) {
          g.quadraticCurveTo(pts[k][0], pts[k][1], (pts[k][0] + pts[k + 1][0]) / 2, (pts[k][1] + pts[k + 1][1]) / 2);
        }
      };
      path();
      g.lineWidth = 30;
      g.strokeStyle = '#08070a';
      g.stroke();
      path();
      g.lineWidth = 19;
      g.strokeStyle = ink;
      g.stroke();
      path();
      g.lineWidth = 2.5;
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.stroke();
      // Drips.
      g.strokeStyle = ink;
      g.lineWidth = 3;
      for (let k = 0; k < 4; k++) {
        const [px, py] = pts[1 + Math.floor(range(r, 0, pts.length - 2))];
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px, Math.min(y0 + cell - 4, py + range(r, 12, 40)));
        g.stroke();
      }
    }
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Paint and metal left to the weather: rust blooming in patches and running
 * in streaks, heavier low down; grime toward the ground. Rust spares the
 * darkest parts (glass, rubber) and makes what it covers rough and dull.
 */
function decay(amount: number): (shader: THREE.WebGLProgramParametersWithUniforms) => void {
  return (shader) => {
    shader.uniforms.uRust = { value: amount };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vObj;
uniform float uRust;
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1, 0, 0)), f.x), mix(dHash(i + vec3(0, 1, 0)), dHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0, 0, 1)), dHash(i + vec3(1, 0, 1)), f.x), mix(dHash(i + vec3(0, 1, 1)), dHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float dN = dNoise(vObj * 1.3) * 0.65 + dNoise(vObj * 4.1) * 0.35;
float dS = dNoise(vec3(vObj.x * 7.0 + vObj.z * 7.0, vObj.y * 0.4, 3.0));
float dLow = 1.0 - smoothstep(0.0, 1.6, vObj.y);
float rust = smoothstep(0.66, 0.84, dN * 0.8 + dS * 0.25 + dLow * 0.32) * uRust;
#ifdef USE_COLOR
rust *= smoothstep(0.015, 0.06, max(vColor.r, max(vColor.g, vColor.b)));
#endif
vec3 rustCol = mix(vec3(0.16, 0.06, 0.025), vec3(0.36, 0.15, 0.05), dNoise(vObj * 9.0));
diffuseColor.rgb = mix(diffuseColor.rgb, rustCol, rust);
diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.6, 0.95, dS) * uRust;
diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.0, 1.1, vObj.y));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, rust);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - rust;');
  };
}

export class Obstacles {
  readonly group = new THREE.Group();
  private spare = new Map<ObstacleKind, Visual[]>();
  private spareBikes = new Map<number, Bike[]>();
  /** which palette each rider's bike was built in */
  private bikeVersion = new WeakMap<Bike, number>();
  private live = new Map<number, Visual>();
  private lights: THREE.PointLight[] = [];
  private time = { value: 0 };
  private arrowTex = makeArrowTexture();
  /** hazard lamps: two sets that flash in turn */
  private blink = { a: { value: 1 }, b: { value: 1 } };

  // Shared materials, one per slot; the accents one per prime.
  private materials: Record<Exclude<Slot, 'accent'>, THREE.Material>;
  private accents = new Map<number, THREE.MeshBasicMaterial>();
  private sign: THREE.MeshBasicMaterial;
  private tags: THREE.MeshStandardMaterial;

  /**
   * Lights in a city in decline (see \`LIGHT_KINDS\`): steady, hazard lamps
   * flashing in turn, failing (stuttering, with bad spells), or dying (dark
   * with the odd sputter). Used by the lights, the accents and the signs.
   */
  private lightsShader = (shader: THREE.WebGLProgramParametersWithUniforms): void => {
    shader.uniforms.uBlinkA = this.blink.a;
    shader.uniforms.uBlinkB = this.blink.b;
    shader.uniforms.uTime = this.time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBlink;\nvarying float vBlink;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlink = aBlink;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uBlinkA;
uniform float uBlinkB;
uniform float uTime;
varying float vBlink;
float lHash(float n) { return fract(sin(n) * 43758.5453); }
float lightLevel(float b) {
  float kind = floor(b + 0.001);
  float seed = fract(b) * 97.0;
  if (kind < 0.5) return 1.0;
  if (kind < 1.5) return uBlinkA;
  if (kind < 2.5) return uBlinkB;
  float tick = floor(uTime * 14.0 + seed);
  if (kind < 3.5) {
    float spell = step(0.8, lHash(seed + floor(uTime * 1.7 + seed)));
    float h = lHash(seed * 3.1 + tick);
    return spell > 0.5 ? (h > 0.5 ? 1.0 : 0.05) : (h > 0.06 ? 1.0 : 0.3);
  }
  return lHash(seed * 7.3 + tick) > 0.93 ? 0.8 : 0.03;
}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= lightLevel(vBlink);');
  };

  constructor(private glowTex: THREE.Texture) {
    const worn = bikeDetail.texture ? wornTexture() : null;
    const env = bikeEnvironment();
    const paint = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.82, metalness: 0.3, map: worn, roughnessMap: worn, bumpMap: worn, bumpScale: 1.5,
      envMap: env, envMapIntensity: 0.45,
    });
    const metal = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.5, metalness: 0.85, map: worn, roughnessMap: worn, envMap: env, envMapIntensity: 1.0,
    });
    paint.onBeforeCompile = decay(0.9);
    metal.onBeforeCompile = decay(0.6);
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    glow.onBeforeCompile = this.lightsShader;
    this.sign = new THREE.MeshBasicMaterial({ map: makeSignTexture(), color: new THREE.Color(1.5, 1.5, 1.5) });
    this.sign.onBeforeCompile = this.lightsShader;
    const tags = makeTagTexture();
    this.tags = new THREE.MeshStandardMaterial({
      map: tags, emissiveMap: tags, emissive: 0xffffff, emissiveIntensity: 0.3, alphaTest: 0.5, roughness: 0.85, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.materials = { paint, metal, glow, sign: this.sign, decal: this.tags };

    for (let i = 0; i < REAL_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 30, 1.7);
      this.lights.push(light);
      this.group.add(light);
    }
  }

  /** The glowing accent for a prime: its palette colour, bright enough to bloom. */
  private accent(level: number): THREE.MeshBasicMaterial {
    let m = this.accents.get(level);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: primeColor(level).multiplyScalar(ACCENT) });
      m.onBeforeCompile = this.lightsShader;
      this.accents.set(level, m);
    }
    return m;
  }

  private make(kind: ObstacleKind): Visual {
    const group = new THREE.Group();
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    const pool = makeGroundGlow(this.glowTex, 0xffffff, 8, 8, 1);
    const label = makeLabel(1.9);
    const v: Visual = {
      kind, group, label, glow, pool, parts: {}, flame: null, model: null, phase: Math.random() * 10, level: 0,
      danger: null, bike: null, bikeHolder: null, arrow: null, lastLane: 0, lean: 0,
    };
    if (kind === 'rider') {
      v.bikeHolder = new THREE.Group();
      group.add(v.bikeHolder);
      v.arrow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.arrowTex, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(1.5, 1.5, 0.6) }),
      );
      v.arrow.scale.setScalar(1.3);
      v.arrow.visible = false;
      v.arrow.renderOrder = 6;
      group.add(v.arrow);
      glow.visible = pool.visible = false;
    } else {
      for (const slot of SLOTS) {
        const mesh = new THREE.Mesh(undefined, slot === 'accent' ? undefined : this.materials[slot]);
        mesh.visible = false;
        v.parts[slot] = mesh;
        group.add(mesh);
      }
    }
    group.add(glow, pool, label);
    this.group.add(group);
    return v;
  }

  /** Dress a visual in the model for its number. */
  private wear(v: Visual, model: Model, level: number): void {
    if (v.model !== model) {
      v.model = model;
      for (const slot of SLOTS) {
        const mesh = v.parts[slot]!;
        const geo = model.geos[slot];
        mesh.visible = !!geo;
        if (geo) mesh.geometry = geo;
      }
      if (model.flames) {
        if (!v.flame) {
          v.flame = new THREE.Mesh(model.flames, new THREE.ShaderMaterial({
            vertexShader: flameVertex,
            fragmentShader: flameFragment,
            uniforms: { uTime: this.time, uSeed: { value: Math.random() * 50 }, uColor: { value: model.light.clone() } },
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }));
          v.flame.renderOrder = 2;
          v.group.add(v.flame);
        }
        v.flame.geometry = model.flames;
        (v.flame.material as THREE.ShaderMaterial).uniforms.uColor.value.copy(model.light);
      }
      if (v.flame) v.flame.visible = !!model.flames;
      const light = model.light;
      v.glow.position.y = Math.min(model.top, 2.2) * 0.7;
      v.glow.material.color.copy(light).multiplyScalar(0.16);
      (v.pool.material as THREE.MeshBasicMaterial).color.copy(light).multiplyScalar(0.28);
      this.placeLabel(v, model.top);
    }
    v.parts.accent!.material = this.accent(level);
  }

  /**
   * Float the number above something `top` metres tall. Tall things carry it
   * on the end facing you instead, low enough to stay in view as you close in.
   */
  private placeLabel(v: Visual, top: number): void {
    const tall = top > 4.2;
    v.label.position.set(0, tall ? 5.2 : top + 1.8, tall ? OBSTACLE_SHAPE[v.kind].halfLength + 0.5 : 0);
    v.label.scale.set(tall ? 6.8 : 5, tall ? 3.4 : 2.5, 1);
  }

  private takeBike(prime: number): Bike {
    const spare = this.spareBikes.get(prime);
    if (spare?.length) return spare.pop()!;
    // The same machine you would ride for this prime, blacked out.
    const bike = generateBike(prime, { tier: primeTier(prime), neonColor: primeColor(prime).getHex(), hostile: true });
    this.bikeVersion.set(bike, paletteVersion());
    return bike;
  }

  /** The palette changed (between runs): forget riders' bikes in the old colours, recolour the accents, repaint the sign. */
  repaint(): void {
    for (const list of this.spareBikes.values()) list.forEach((b) => b.dispose());
    this.spareBikes.clear();
    for (const [level, m] of this.accents) m.color.copy(primeColor(level)).multiplyScalar(ACCENT);
    this.sign.map?.dispose();
    this.sign.map = makeSignTexture();
    this.tags.map?.dispose();
    this.tags.map = this.tags.emissiveMap = makeTagTexture();
  }

  private release(v: Visual): void {
    v.group.visible = false;
    if (v.bike && v.bikeHolder) {
      v.bikeHolder.remove(v.bike.group);
      if (this.bikeVersion.get(v.bike) === paletteVersion()) {
        const list = this.spareBikes.get(v.level) ?? [];
        list.push(v.bike);
        this.spareBikes.set(v.level, list);
      } else v.bike.dispose();
      v.bike = null;
    }
    v.level = 0;
    const list = this.spare.get(v.kind) ?? [];
    list.push(v);
    this.spare.set(v.kind, list);
  }

  /** Set an obstacle's number, and anything about it that depends on the number. */
  private setLevel(v: Visual, level: number): void {
    if (v.level === level) return;
    v.level = level;
    v.danger = null;
    if (v.kind === 'rider') {
      if (!v.bikeHolder) return;
      v.bike = this.takeBike(level);
      // Enemy riders wear their number as well as showing it overhead.
      v.bike.setJacket(String(level), primeColor(level));
      v.bikeHolder.add(v.bike.group);
      this.placeLabel(v, v.bike.height);
    } else this.wear(v, modelFor(v.kind, level), level);
  }

  /**
   * Hand over an enemy rider's bike, for a wipeout. Returns the model and
   * where it is, or null if that obstacle is not a rider on screen.
   */
  surrenderRider(id: number): { bike: Bike; x: number; y: number } | null {
    const v = this.live.get(id);
    if (!v || !v.bike || !v.bikeHolder) return null;
    const bike = v.bike;
    v.bikeHolder.remove(bike.group);
    v.bike = null;
    return { bike, x: v.group.position.x, y: v.group.position.y };
  }

  /**
   * Match the drawn obstacles to the ones the simulation currently has.
   * @param place where an obstacle sits: across the road, and how high (side roads climb), or hidden (on a road that has gone out of sight)
   */
  update(
    obstacles: readonly Obstacle[],
    dist: number,
    place: (o: Obstacle) => { x: number; y: number; hidden?: boolean },
    dt: number,
    danger: (o: Obstacle) => boolean = () => true,
  ): void {
    this.time.value += dt;
    const t = this.time.value;

    // Hazard lamps flash in turn.
    const on = Math.sin(t * 9) > 0;
    this.blink.a.value = on ? 3 : 0.25;
    this.blink.b.value = on ? 0.25 : 3;

    const seen = new Set<number>();
    for (const o of obstacles) {
      seen.add(o.id);
      let v = this.live.get(o.id);
      if (!v) {
        v = this.spare.get(o.kind)?.pop() ?? this.make(o.kind);
        v.group.visible = true;
        v.lastLane = o.lane;
        v.lean = 0;
        this.live.set(o.id, v);
      }
      this.setLevel(v, o.level);
      // A number that would hurt you burns in full colour; one you can ride through is dim and grey.
      const threat = danger(o);
      if (threat !== v.danger) {
        v.danger = threat;
        setHologram(v.label, String(o.level), primeColor(o.level), threat);
      }
      const at = place(o);
      v.group.position.set(at.x, at.y, -(o.d - dist));
      v.group.visible = !at.hidden;
      // Built large, but never wider than its lane.
      if (o.kind !== 'rider') v.group.scale.set(Math.min(OBSTACLE_SCALE, 1.14 / OBSTACLE_SHAPE[o.kind].halfWidth), OBSTACLE_SCALE, OBSTACLE_SCALE);
      const flicker = v.model?.flickers ? 0.85 + 0.15 * Math.sin(t * 13 + v.phase) * Math.sin(t * 7.3 + v.phase * 2) : 1;
      v.glow.scale.setScalar(5 * flicker);
      v.pool.scale.setScalar(flicker);
      // Holograms shimmer, and now and then glitch.
      const glitch = Math.sin(t * 3.1 + v.phase * 7) > 0.985 ? 0.35 : 1;
      v.label.material.opacity = (0.86 + 0.14 * Math.sin(t * 31 + v.phase)) * glitch;

      if (o.kind === 'rider' && v.bike && v.bikeHolder) {
        const lateral = dt > 0 ? (o.lane - v.lastLane) / dt : 0;
        v.lastLane = o.lane;
        v.lean += (THREE.MathUtils.clamp(-lateral * 0.25, -0.5, 0.5) - v.lean) * Math.min(1, dt * 10);
        v.bikeHolder.rotation.set(0, v.lean * 0.4, v.lean);
        for (let w = 0; w < 2; w++) v.bike.wheels[w].rotation.z -= (o.v * dt) / v.bike.wheelRadii[w];
        if (v.arrow) {
          const dir = Math.sign(o.targetLane - o.lane);
          const blinking = o.signal > 0 && Math.sin(t * 22) > -0.2;
          v.arrow.visible = dir !== 0 && (blinking || o.signal <= 0);
          v.arrow.position.set(dir * 1.25, 1.1, 0);
          v.arrow.material.rotation = dir < 0 ? Math.PI : 0;
        }
      }
    }
    for (const [id, v] of this.live) {
      if (!seen.has(id)) {
        this.release(v);
        this.live.delete(id);
      }
    }

    // Real lights go to whatever lit thing is nearest the bikes.
    const nearest = [...this.live.values()]
      .filter((v) => v.model && v.group.visible && v.group.position.z < 8 && v.group.position.z > -90)
      .sort((a, b) => Math.abs(a.group.position.z) - Math.abs(b.group.position.z));
    for (let i = 0; i < this.lights.length; i++) {
      const light = this.lights[i];
      const v = nearest[i];
      if (!v) {
        light.intensity = 0;
        continue;
      }
      const z = v.group.position.z;
      light.position.set(v.group.position.x, 2.6, z + 1.5);
      const model = v.model!;
      light.color.copy(model.light);
      const near = 1 - THREE.MathUtils.smoothstep(Math.abs(z), 45, 90);
      const flicker = model.flickers ? 0.8 + 0.2 * Math.sin(t * 17 + v.phase) * Math.sin(t * 9.1 + v.phase) : 0.9;
      light.intensity = model.lightPower * near * flicker;
    }
  }
}
