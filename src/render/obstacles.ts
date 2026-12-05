/**
 * Everything in the road. What a thing is tells you its prime: a holo-cone is
 * 2, a delivery drone down on its crates 3, a leaking power cell 5, and so on
 * up through a street-food cart, hover-taxis, freight pods and a robo-bus to a
 * crane, a walker mech, a rocket and the mega-spires. Enemy riders are the
 * exception: they ride the bike that belongs to their prime.
 *
 * The models are in `obstacleModels.ts`, built once per kind and shared. They
 * keep their natural materials (paint, metal, concrete, fire); their accent
 * lights, like the hologram number above each, take the prime's colour from
 * the current palette. Visuals are pooled and reused, and a handful of real
 * lights follow whatever is nearest.
 */
import * as THREE from 'three';
import { kindForLevel, OBSTACLE_SCALE, OBSTACLE_SHAPE, stackHeight, type Obstacle, type ObstacleKind } from '../sim/sim';
import { makeRng, range } from '../sim/rng';
import { bikeDetail, bikeEnvironment, generateBike, wornTexture, type Bike } from './bike';
import { currentPalette, paletteVersion, primeColor, primeTier } from './colors';
import { makeLabel, setHologram } from './labels';
import { modelFor, SLOTS, type Model, type Slot } from './obstacleModels';
import { cjkWorks } from './signs';
import { makeGroundGlow } from './world';

const REAL_LIGHTS = 3;
/** How brightly the prime-coloured accents burn (above 1, so the bloom catches them). */
const ACCENT = 3;

const NAMES: Record<ObstacleKind, string> = {
  cone: 'holo-cone', tyres: 'downed delivery drone', barrel: 'leaking power cell', barrier: 'mag-barrier',
  skip: 'street-food cart', car: 'burning hover-taxi', van: 'delivery pod', container: 'maglev freight pod',
  bus: 'robo-bus', tanker: 'hydrogen tanker', transporter: 'taxi transporter', stack: 'freight pods stacked',
  crane: 'crane', mech: 'walker mech', billboard: 'holo-billboard tower', rocket: 'launch rocket', spire: 'mega-spire',
  rider: 'enemy rider',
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

/** Darken the worn finish toward the ground, where road spray and soot collect. */
function grimeLow(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vGrimeY;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrimeY = position.y;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGrimeY;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.0, 1.1, vGrimeY));');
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
    paint.onBeforeCompile = grimeLow;
    metal.onBeforeCompile = grimeLow;
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    glow.onBeforeCompile = (shader) => {
      shader.uniforms.uBlinkA = this.blink.a;
      shader.uniforms.uBlinkB = this.blink.b;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aBlink;\nvarying float vBlink;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlink = aBlink;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uBlinkA;\nuniform float uBlinkB;\nvarying float vBlink;')
        .replace('#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.rgb *= vBlink < 0.5 ? 1.0 : (vBlink < 1.5 ? uBlinkA : uBlinkB);');
    };
    this.sign = new THREE.MeshBasicMaterial({ map: makeSignTexture(), color: new THREE.Color(1.5, 1.5, 1.5) });
    this.materials = { paint, metal, glow, sign: this.sign };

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
   * @param place where an obstacle sits: across the road, and how high (side roads climb)
   */
  update(
    obstacles: readonly Obstacle[],
    dist: number,
    place: (o: Obstacle) => { x: number; y: number },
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
      .filter((v) => v.model && v.group.position.z < 8 && v.group.position.z > -90)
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
