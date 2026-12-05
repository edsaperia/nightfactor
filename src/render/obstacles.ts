/**
 * Everything in the road. What a thing is tells you its prime: a traffic cone
 * is 2, a stack of tyres 3, a burning barrel 5, and so on up through skips,
 * wrecks, vans, containers and buses to towers of containers. Enemy riders are
 * the exception: they ride the bike that belongs to their prime.
 *
 * Objects keep their natural colours (orange fire, amber hazard lights). Only
 * the hologram number above each takes its prime's colour. Models are pooled
 * and reused, and a handful of real lights follow whatever is nearest.
 */
import * as THREE from 'three';
import { obstacleHeight, OBSTACLE_SCALE, OBSTACLE_SHAPE, stackHeight, type Obstacle, type ObstacleKind } from '../sim/sim';
import { makeRng, pick, range } from '../sim/rng';
import { generateBike, type Bike } from './bike';
import { currentPalette, paletteVersion, primeColor, primeTier } from './colors';
import { makeLabel, setHologram } from './labels';
import { makeGroundGlow } from './world';

const REAL_LIGHTS = 3;
const FIRE = new THREE.Color(1.0, 0.42, 0.06);
const FLARE = new THREE.Color(1.0, 0.1, 0.12);
const AMBER = new THREE.Color(1.0, 0.6, 0.08);
const CONTAINER_H = 2.5;

const flameVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const flameFragment = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uColor;
  varying vec2 vUv;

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
    float y = vUv.y;
    float x = (vUv.x - 0.5) * 2.0;
    float n = fbm(vec2(vUv.x * 3.0 + uSeed, y * 2.6 - uTime * 2.4));
    float sway = (fbm(vec2(uSeed * 3.1, y * 1.5 - uTime * 1.3)) - 0.5) * 0.9 * y;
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
  /** faint cone of light projecting the number */
  beam: THREE.Mesh;
  glow: THREE.Sprite;
  pool: THREE.Mesh;
  /** the colour of the light it gives off, and how strongly */
  light: THREE.Color;
  lightPower: number;
  flickers: boolean;
  level: number;
  phase: number;
  /** whether its number is currently shown as a threat (null: not yet decided) */
  danger: boolean | null;
  /** container stacks only: the containers, bottom first, and the lamps on top */
  storeys: THREE.Object3D[];
  topLamps: THREE.Object3D | null;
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

/** A glowing advertisement in made-up glyphs, for the billboard. */
function makeAdTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 384;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 384);
  // In the palette's neon.
  const neon = currentPalette().neon;
  grad.addColorStop(0, neon[0]);
  grad.addColorStop(0.55, neon[neon.length - 1]);
  grad.addColorStop(1, neon[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 384);
  g.fillStyle = 'rgba(8,4,20,0.82)';
  g.fillRect(8, 8, 112, 368);
  const r = makeRng(31337);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 9;
  g.lineCap = 'square';
  for (let i = 0; i < 4; i++) {
    const top = 36 + i * 84;
    for (let k = 0; k < 5; k++) {
      const x1 = Math.floor(range(r, 0, 3));
      const y1 = Math.floor(range(r, 0, 3));
      const across = range(r, 0, 1) < 0.5;
      const x2 = across ? Math.floor(range(r, 0, 3)) : x1;
      const y2 = across ? y1 : Math.floor(range(r, 0, 3));
      g.beginPath();
      g.moveTo(30 + x1 * 34, top + y1 * 26);
      g.lineTo(30 + x2 * 34, top + y2 * 26);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Red and white warning chevrons, as on the back of a lorry. */
function makeChevronTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2f2f2';
  g.fillRect(0, 0, 128, 32);
  g.fillStyle = '#e01818';
  for (let x = -32; x < 160; x += 32) {
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 16, 32);
    g.lineTo(x + 48, 0);
    g.lineTo(x + 32, 0);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  private rng = makeRng(4242);

  // Shared shapes.
  private box = new THREE.BoxGeometry(1, 1, 1);
  private barrelGeo = new THREE.CylinderGeometry(0.44, 0.4, 1.05, 14, 1, true);
  private rimGeo = new THREE.TorusGeometry(0.44, 0.03, 5, 14);
  private discGeo = new THREE.CircleGeometry(0.42, 14);
  private coneGeo = new THREE.ConeGeometry(0.2, 0.66, 12, 1, true);
  private tyreGeo = new THREE.TorusGeometry(0.27, 0.13, 8, 16);
  private wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12);
  private flameGeo = new THREE.PlaneGeometry(1.7, 2.0);
  private beamGeo = new THREE.CylinderGeometry(0.85, 0.06, 1, 10, 1, true);
  private barrierGeo: THREE.ExtrudeGeometry;
  /** a drum lying along the road, one metre long and one across */
  private drumGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 18);
  /** an upright drum, one metre tall and one across */
  private tubeGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 18);
  private noseGeo = new THREE.ConeGeometry(0.5, 1, 18);
  private pyramidGeo = new THREE.ConeGeometry(0.71, 1, 4);

  // Shared materials. Things keep their own colours whatever their prime.
  private rust = new THREE.MeshStandardMaterial({ color: 0x3a1d12, roughness: 0.85, metalness: 0.2, side: THREE.DoubleSide });
  private dark = new THREE.MeshStandardMaterial({ color: 0x1c1a1d, roughness: 0.6, metalness: 0.7 });
  private concrete = new THREE.MeshStandardMaterial({ color: 0x6d6a72, roughness: 0.9 });
  private charred = new THREE.MeshStandardMaterial({ color: 0x17140f, roughness: 0.7, metalness: 0.5 });
  private rubber = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.9 });
  private coneOrange = new THREE.MeshStandardMaterial({
    color: 0xff5a10, roughness: 0.6, emissive: 0xff4a00, emissiveIntensity: 0.35, side: THREE.DoubleSide,
  });
  private white = new THREE.MeshStandardMaterial({ color: 0xe8e8ee, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.2 });
  private skipYellow = new THREE.MeshStandardMaterial({ color: 0x9a7a12, roughness: 0.8, metalness: 0.3 });
  private vanWhite = new THREE.MeshStandardMaterial({ color: 0x9a9aa6, roughness: 0.6, metalness: 0.4 });
  private busBody = new THREE.MeshStandardMaterial({ color: 0x2c3a4a, roughness: 0.6, metalness: 0.5 });
  private glass = new THREE.MeshStandardMaterial({ color: 0x06080c, roughness: 0.15, metalness: 0.9 });
  private steel = new THREE.MeshStandardMaterial({ color: 0xb4bac4, roughness: 0.22, metalness: 0.95 });
  private gunmetal = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.45, metalness: 0.8 });
  private rocketWhite = new THREE.MeshStandardMaterial({ color: 0xd8d8de, roughness: 0.4, metalness: 0.3 });
  private cabRed = new THREE.MeshStandardMaterial({ color: 0x7a1414, roughness: 0.5, metalness: 0.5 });
  private advert = new THREE.MeshBasicMaterial({ map: makeAdTexture(), color: new THREE.Color(1.5, 1.5, 1.5) });
  private hazardOrange = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.7, 0.05) });
  private containerMats = [0x7a2a1c, 0x1f5a5a, 0x244a7a, 0x8a5a16, 0x4a4a52].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.4 }),
  );
  private embers = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.4, 0.06).multiplyScalar(1.6) });
  private tailRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.12, 0.1) });
  private windowGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.85, 0.5) });
  private chevrons = new THREE.MeshBasicMaterial({ map: makeChevronTexture(), color: new THREE.Color(1.15, 1.15, 1.15) });
  /** hazard lamps: two sets that flash alternately */
  private blinkA = new THREE.MeshBasicMaterial();
  private blinkB = new THREE.MeshBasicMaterial();

  constructor(private glowTex: THREE.Texture) {
    this.flameGeo.translate(0, 1.0, 0);
    this.beamGeo.translate(0, 0.5, 0);
    this.coneGeo.translate(0, 0.37, 0);
    this.wheelGeo.rotateZ(Math.PI / 2);
    this.tyreGeo.rotateX(Math.PI / 2);
    this.drumGeo.rotateX(Math.PI / 2);
    this.tubeGeo.translate(0, 0.5, 0);
    this.noseGeo.translate(0, 0.5, 0);
    this.pyramidGeo.translate(0, 0.5, 0);
    this.pyramidGeo.rotateY(Math.PI / 4);
    // Road-barrier cross-section, extruded across the lane.
    const shape = new THREE.Shape();
    shape.moveTo(-0.34, 0);
    shape.lineTo(0.34, 0);
    shape.lineTo(0.24, 0.22);
    shape.lineTo(0.1, 0.36);
    shape.lineTo(0.08, 0.92);
    shape.lineTo(-0.08, 0.92);
    shape.lineTo(-0.1, 0.36);
    shape.lineTo(-0.24, 0.22);
    shape.closePath();
    this.barrierGeo = new THREE.ExtrudeGeometry(shape, { depth: 1.7, bevelEnabled: false });
    this.barrierGeo.translate(0, 0, -0.85);
    this.barrierGeo.rotateY(Math.PI / 2);

    for (let i = 0; i < REAL_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 30, 1.7);
      this.lights.push(light);
      this.group.add(light);
    }
  }

  private make(kind: ObstacleKind): Visual {
    const group = new THREE.Group();
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    const pool = makeGroundGlow(this.glowTex, 0xffffff, 8, 8, 1);
    const label = makeLabel(1.9);
    const beam = new THREE.Mesh(
      this.beamGeo,
      new THREE.MeshBasicMaterial({
        transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    const v: Visual = {
      kind, group, label, beam, glow, pool, light: AMBER.clone(), lightPower: 22, flickers: false, level: 0,
      phase: Math.random() * 10, danger: null, storeys: [], topLamps: null, bike: null, bikeHolder: null, arrow: null,
      lastLane: 0, lean: 0,
    };

    /** Add a box (or other shape) at a position, with a size. */
    const add = (
      mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1,
      geo: THREE.BufferGeometry = this.box, parent: THREE.Object3D = group,
    ) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      parent.add(m);
      return m;
    };
    const flame = (x: number, y: number, z: number, scale: number, color = FIRE) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: flameVertex,
        fragmentShader: flameFragment,
        uniforms: { uTime: this.time, uSeed: { value: Math.random() * 50 }, uColor: { value: color.clone() } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      // Two crossed sheets, so the flame has volume from any angle.
      for (const rot of [0, Math.PI / 2]) {
        const sheet = add(mat, x, y, z, scale, scale, scale, this.flameGeo);
        sheet.rotation.y = rot;
        sheet.renderOrder = 2;
      }
      v.light = color.clone();
      v.lightPower = 55;
      v.flickers = true;
    };
    /** A pair of hazard lamps that flash alternately. */
    const lamps = (halfWidth: number, y: number, z: number, size = 0.16) => {
      add(this.blinkA, -halfWidth, y, z, size, size, size);
      add(this.blinkB, halfWidth, y, z, size, size, size);
    };
    const wheels = (halfWidth: number, zs: number[], radius = 1) => {
      for (const x of [-halfWidth, halfWidth]) {
        for (const z of zs) add(this.rubber, x, 0.34 * radius, z, 1, radius, radius, this.wheelGeo);
      }
    };
    const container = (y: number, parent: THREE.Object3D) => {
      const mat = pick(this.rng, this.containerMats);
      const c = new THREE.Group();
      c.position.y = y;
      add(mat, 0, CONTAINER_H / 2, 0, 2.2, CONTAINER_H - 0.06, 6.1, this.box, c);
      // Corrugation: raised ribs along both sides.
      for (let i = 0; i < 9; i++) {
        const z = -2.7 + i * 0.675;
        for (const x of [-1.11, 1.11]) add(mat, x, CONTAINER_H / 2, z, 0.05, CONTAINER_H - 0.4, 0.28, this.box, c);
      }
      // Door bars on the end facing you.
      for (const x of [-0.55, 0.55]) add(this.dark, x, CONTAINER_H / 2, 3.07, 0.06, CONTAINER_H - 0.3, 0.05, this.box, c);
      parent.add(c);
      return c;
    };

    let top = OBSTACLE_SHAPE[kind].height;
    if (kind === 'cone') {
      add(this.coneOrange, 0, 0, 0, 1, 1, 1, this.coneGeo);
      add(this.coneOrange, 0, 0.025, 0, 0.5, 0.05, 0.5);
      add(this.white, 0, 0.36, 0, 0.26, 0.1, 0.26);
      add(this.blinkA, 0, 0.74, 0, 0.1, 0.1, 0.1);
      v.lightPower = 12;
    } else if (kind === 'tyres') {
      for (let i = 0; i < 3; i++) add(this.rubber, range(this.rng, -0.04, 0.04), 0.13 + i * 0.25, range(this.rng, -0.04, 0.04), 1, 1, 1, this.tyreGeo);
      // A road flare burning on top.
      flame(0, 0.7, 0, 0.42, FLARE);
      v.lightPower = 30;
      top = 1.5;
    } else if (kind === 'barrel') {
      add(this.rust, 0, 0.525, 0, 1, 1, 1, this.barrelGeo);
      for (const y of [0.3, 0.72, 1.05]) add(this.dark, 0, y, 0, 1, 1, 1, this.rimGeo).rotation.x = Math.PI / 2;
      add(this.embers, 0, 0.92, 0, 1, 1, 1, this.discGeo).rotation.x = -Math.PI / 2;
      flame(0, 0.85, 0, 1);
      top = 2.9;
    } else if (kind === 'barrier') {
      add(this.concrete, 0, 0, 0, 1, 1.2, 1, this.barrierGeo);
      add(this.chevrons, 0, 0.76, 0.105, 1.6, 0.22, 0.02);
      lamps(0.62, 1.2, 0, 0.17);
    } else if (kind === 'skip') {
      add(this.skipYellow, 0, 0.72, 0, 1.7, 1.1, 2.0);
      add(this.skipYellow, 0, 1.24, 0, 1.78, 0.08, 2.2);
      for (const z of [-0.9, 0.9]) add(this.dark, 0, 0.1, z, 1.5, 0.2, 0.12);
      add(this.chevrons, 0, 0.72, 1.01, 1.5, 0.28, 0.02);
      lamps(0.78, 1.36, 1.0);
      // Rubbish smouldering inside.
      add(this.embers, 0, 1.22, 0, 3.4, 4.2, 1, this.discGeo).rotation.x = -Math.PI / 2;
      flame(0.2, 1.1, -0.2, 0.75);
      top = 2.7;
    } else if (kind === 'car') {
      add(this.charred, 0, 0.62, 0, 1.4, 0.54, 3.4);
      add(this.charred, 0, 1.1, 0.25, 1.25, 0.5, 1.7);
      wheels(0.72, [-1.1, 1.1], 0.9);
      for (const x of [-0.5, 0.5]) add(this.tailRed, x, 0.66, 1.71, 0.3, 0.09, 0.03);
      flame(0, 1.0, -1.1, 1.25);
      flame(0.2, 0.9, 0.3, 0.7);
      top = 3.3;
    } else if (kind === 'van') {
      add(this.vanWhite, 0, 1.2, 0.5, 1.8, 1.6, 3.4);
      add(this.vanWhite, 0, 0.95, -1.7, 1.75, 1.1, 1.0);
      add(this.glass, 0, 1.45, -1.9, 1.6, 0.5, 0.62);
      wheels(0.86, [-1.5, 1.4]);
      add(this.dark, 0, 0.36, 2.22, 1.8, 0.16, 0.06);
      for (const x of [-0.78, 0.78]) add(this.tailRed, x, 0.62, 2.21, 0.14, 0.34, 0.03);
      lamps(0.78, 1.82, 2.21, 0.15);
      add(this.chevrons, 0, 0.62, 2.215, 1.2, 0.2, 0.02);
    } else if (kind === 'container') {
      container(0.04, group);
      add(this.chevrons, 0, 0.5, 3.1, 2.0, 0.34, 0.02);
      lamps(0.98, CONTAINER_H + 0.12, 2.9, 0.2);
    } else if (kind === 'bus') {
      add(this.busBody, 0, 1.65, 0, 2.1, 2.5, 8.5);
      add(this.glass, 0, 2.05, 0, 2.14, 0.8, 8.0);
      // A few windows still lit inside.
      for (let i = 0; i < 6; i++) {
        if (i % 3 === 1) continue;
        for (const x of [-1.075, 1.075]) add(this.windowGlow, x, 2.05, -3.2 + i * 1.3, 0.02, 0.6, 0.9);
      }
      add(this.windowGlow, 0, 2.2, 4.26, 1.5, 0.7, 0.02);
      wheels(1.0, [-2.9, 2.6, 3.3], 1.3);
      for (const x of [-0.85, 0.85]) add(this.tailRed, x, 0.9, 4.26, 0.22, 0.5, 0.03);
      add(this.chevrons, 0, 0.6, 4.265, 1.7, 0.26, 0.02);
      flame(0, 2.75, -2.5, 1.5);
      top = 4.9;
    } else if (kind === 'tanker') {
      // Fuel tanker: cab, chassis and a polished tank.
      add(this.cabRed, 0, 1.75, -4.3, 2.2, 2.3, 2.2);
      add(this.glass, 0, 2.3, -5.3, 2.0, 0.8, 0.3);
      add(this.dark, 0, 0.8, 0.4, 1.9, 0.3, 10.2);
      add(this.steel, 0, 2.2, 1.2, 2.2, 2.6, 8.0, this.drumGeo);
      for (const z of [-1.4, 1.2, 3.8]) add(this.dark, 0, 2.2, z, 2.26, 2.66, 0.12, this.drumGeo);
      wheels(0.95, [-4.4, 1.6, 2.9, 4.2], 1.4);
      const diamond = add(this.hazardOrange, 0, 2.2, 5.22, 0.8, 0.8, 0.02);
      diamond.rotation.z = Math.PI / 4;
      for (const x of [-0.85, 0.85]) add(this.tailRed, x, 0.95, 5.5, 0.22, 0.4, 0.03);
      add(this.chevrons, 0, 0.7, 5.52, 1.4, 0.24, 0.02);
      lamps(0.9, 3.55, 5.0, 0.2);
    } else if (kind === 'transporter') {
      // Car transporter: two decks of burnt-out cars.
      add(this.vanWhite, 0, 1.7, -6.0, 2.2, 2.3, 2.0);
      add(this.glass, 0, 2.2, -6.95, 2.0, 0.8, 0.2);
      for (const y of [1.0, 2.75]) add(this.gunmetal, 0, y, 0.9, 2.15, 0.14, 11.6);
      for (const z of [-4.6, -1.0, 2.6, 6.2]) {
        for (const x of [-1.03, 1.03]) add(this.gunmetal, x, 1.95, z, 0.1, 1.9, 0.12);
      }
      for (const y of [1.07, 2.82]) {
        for (const z of [-2.0, 3.2]) {
          add(this.charred, 0, y + 0.42, z, 1.5, 0.5, 3.8);
          add(this.charred, 0, y + 0.9, z + 0.2, 1.35, 0.5, 1.9);
        }
      }
      wheels(0.95, [-6.0, 4.0, 5.3], 1.3);
      for (const x of [-0.85, 0.85]) add(this.tailRed, x, 0.75, 6.72, 0.22, 0.4, 0.03);
      add(this.chevrons, 0, 0.45, 6.74, 1.6, 0.24, 0.02);
      lamps(1.0, 4.3, 6.5, 0.2);
      flame(0, 3.5, 3.0, 1.1);
    } else if (kind === 'crane') {
      // Mobile crane with its boom raised.
      add(this.skipYellow, 0, 1.15, 0, 2.1, 1.0, 9.6);
      add(this.skipYellow, 0, 2.2, -3.9, 2.0, 1.2, 1.7);
      add(this.glass, 0, 2.4, -4.72, 1.8, 0.7, 0.1);
      add(this.gunmetal, 0, 2.2, 1.6, 1.9, 1.3, 2.6);
      wheels(0.95, [-3.6, -2.2, 2.4, 3.8], 1.4);
      const boom = add(this.skipYellow, 0, 5.4, 1.2, 0.55, 0.55, 8.6);
      boom.rotation.x = 0.82;
      const inner = add(this.gunmetal, 0, 7.5, -1.05, 0.36, 0.36, 2.6);
      inner.rotation.x = 0.82;
      add(this.dark, 0, 6.6, -1.9, 0.05, 3.2, 0.05);
      add(this.hazardOrange, 0, 4.9, -1.9, 0.4, 0.5, 0.3);
      add(this.blinkA, 0, 8.55, -1.95, 0.24, 0.24, 0.24);
      for (const x of [-0.85, 0.85]) add(this.tailRed, x, 1.2, 4.82, 0.22, 0.4, 0.03);
      add(this.chevrons, 0, 0.9, 4.84, 1.6, 0.24, 0.02);
      lamps(0.9, 2.95, 2.8, 0.2);
    } else if (kind === 'mech') {
      // A walker, stopped in the road and looking back at you.
      for (const side of [-1, 1]) {
        const x = side * 0.72;
        add(this.gunmetal, x, 0.22, 0.2, 0.75, 0.44, 1.9);
        const shin = add(this.gunmetal, x, 2.0, -0.25, 0.46, 3.4, 0.6);
        shin.rotation.x = -0.2;
        add(this.steel, x, 3.75, -0.6, 0.62, 0.62, 0.7);
        const thigh = add(this.gunmetal, x, 5.1, -0.2, 0.56, 2.9, 0.72);
        thigh.rotation.x = 0.28;
        // Arm, ending in a gun.
        add(this.gunmetal, side * 1.0, 7.3, 0.1, 0.2, 2.2, 0.5);
        add(this.dark, side * 1.0, 6.3, 0.6, 0.16, 0.16, 1.5);
        add(side < 0 ? this.blinkA : this.blinkB, side * 0.95, 9.1, 0.3, 0.2, 0.2, 0.2);
      }
      add(this.gunmetal, 0, 6.5, 0.15, 2.0, 0.8, 1.2);
      add(this.gunmetal, 0, 8.0, 0.1, 1.9, 2.2, 1.5);
      add(this.steel, 0, 8.1, 0.88, 1.3, 1.2, 0.1);
      add(this.gunmetal, 0, 9.75, 0.25, 1.0, 1.0, 1.1);
      add(this.tailRed, 0, 9.8, 0.82, 0.8, 0.16, 0.04);
      v.light = new THREE.Color(1, 0.12, 0.1);
      v.lightPower = 35;
    } else if (kind === 'billboard') {
      // A tall glowing advert on two legs.
      for (const x of [-0.95, 0.95]) add(this.gunmetal, x, 5.75, 0, 0.28, 11.5, 0.28);
      for (const y of [2.2, 4.4]) add(this.gunmetal, 0, y, 0, 1.9, 0.14, 0.14);
      add(this.dark, 0, 7.6, -0.1, 2.24, 7.4, 0.24);
      add(this.advert, 0, 7.6, 0.03, 2.1, 7.2, 0.02);
      add(this.chevrons, 0, 0.5, 0.16, 2.1, 0.3, 0.02);
      lamps(1.0, 11.6, 0, 0.2);
      v.light = new THREE.Color(0.8, 0.3, 1.0);
      v.lightPower = 60;
    } else if (kind === 'rocket') {
      // A rocket stood upright on its launch truck.
      add(this.gunmetal, 0, 1.0, 0, 2.1, 0.9, 10.4);
      add(this.gunmetal, 0, 2.1, -4.2, 2.1, 1.4, 2.0);
      add(this.glass, 0, 2.3, -5.22, 1.9, 0.7, 0.1);
      wheels(0.95, [-4.2, -2.8, 1.6, 3.0, 4.4], 1.4);
      add(this.rocketWhite, 0, 1.5, 2.6, 1.9, 12.6, 1.9, this.tubeGeo);
      for (const y of [4.6, 8.8]) add(this.dark, 0, y, 2.6, 1.94, 0.5, 1.94, this.tubeGeo);
      add(this.cabRed, 0, 14.1, 2.6, 1.9, 2.0, 1.9, this.noseGeo);
      for (const [fx, fz] of [[0.95, 0], [-0.95, 0], [0, 0.95], [0, -0.95]]) {
        add(this.cabRed, fx * 1.15, 2.4, 2.6 + fz * 1.15, fx ? 0.5 : 0.08, 2.0, fz ? 0.5 : 0.08);
      }
      // Gantry arm holding it up.
      add(this.gunmetal, 0, 5.6, 1.2, 0.3, 8.4, 0.3);
      for (const y of [4.0, 7.5, 9.6]) add(this.gunmetal, 0, y, 1.6, 0.9, 0.16, 0.9);
      for (const y of [6.0, 11.0, 13.9]) add(this.tailRed, 0, y, 3.58, 0.3, 0.3, 0.06);
      add(this.chevrons, 0, 0.75, 5.22, 1.8, 0.26, 0.02);
      lamps(0.95, 1.6, 5.2, 0.2);
      v.light = new THREE.Color(1, 0.2, 0.15);
      v.lightPower = 40;
    } else if (kind === 'spire') {
      // A city spire, as tall as its prime demands. Built one metre high and stretched.
      const body = new THREE.Group();
      add(this.busBody, 0, 0.5, 0, 2.2, 1, 3.0, this.box, body);
      for (const x of [-1.11, 1.11]) {
        for (const z of [-0.9, 0, 0.9]) add(this.windowGlow, x, 0.52, z, 0.02, 0.9, 0.16, this.box, body);
      }
      for (const x of [-0.6, 0, 0.6]) add(this.windowGlow, x, 0.52, 1.51, 0.14, 0.9, 0.02, this.box, body);
      group.add(body);
      v.storeys.push(body);
      v.topLamps = new THREE.Group();
      add(this.gunmetal, 0, 0, 0, 2.2, 2.6, 3.0, this.pyramidGeo, v.topLamps);
      add(this.tailRed, 0, 2.7, 0, 0.3, 0.3, 0.3, this.box, v.topLamps);
      group.add(v.topLamps);
      add(this.chevrons, 0, 0.6, 1.53, 2.1, 0.34, 0.02);
      lamps(1.0, 1.6, 1.5, 0.2);
      v.light = new THREE.Color(1.0, 0.8, 0.5);
      v.lightPower = 45;
    } else if (kind === 'stack') {
      for (let i = 0; i < 6; i++) v.storeys.push(container(0.04 + i * CONTAINER_H, group));
      add(this.chevrons, 0, 0.5, 3.1, 2.0, 0.34, 0.02);
      lamps(0.98, 1.6, 3.08, 0.2);
      v.topLamps = new THREE.Group();
      add(this.blinkB, -0.98, 0.12, 2.9, 0.2, 0.2, 0.2, this.box, v.topLamps);
      add(this.blinkA, 0.98, 0.12, 2.9, 0.2, 0.2, 0.2, this.box, v.topLamps);
      group.add(v.topLamps);
    } else {
      v.bikeHolder = new THREE.Group();
      group.add(v.bikeHolder);
      v.arrow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.arrowTex, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(1.5, 1.2, 0.6) }),
      );
      v.arrow.scale.setScalar(1.3);
      v.arrow.visible = false;
      v.arrow.renderOrder = 6;
      group.add(v.arrow);
      v.lightPower = 0;
    }

    glow.position.y = Math.min(top, 2.2) * 0.7;
    glow.scale.setScalar(5);
    glow.material.color.copy(v.light).multiplyScalar(kind === 'rider' ? 0 : 0.16);
    (pool.material as THREE.MeshBasicMaterial).color.copy(v.light).multiplyScalar(kind === 'rider' ? 0 : 0.28);
    (beam.material as THREE.MeshBasicMaterial).color.setRGB(0.5, 0.7, 0.9);
    this.placeLabel(v, top);
    // The projector beam under each number is switched off: plain floating digits read cleaner.
    beam.visible = false;
    group.add(glow, pool, label, beam);
    this.group.add(group);
    return v;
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

  /** The palette changed (between runs): forget riders' bikes in the old colours, and repaint the billboard. */
  repaint(): void {
    for (const list of this.spareBikes.values()) list.forEach((b) => b.dispose());
    this.spareBikes.clear();
    this.advert.map?.dispose();
    this.advert.map = makeAdTexture();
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
    if (v.kind === 'stack') {
      const high = stackHeight(level);
      v.storeys.forEach((c, i) => (c.visible = i < high));
      const top = 0.04 + high * CONTAINER_H;
      if (v.topLamps) v.topLamps.position.y = top;
      this.placeLabel(v, top + 0.2);
    } else if (v.kind === 'spire') {
      const top = obstacleHeight(level) - 2.6;
      v.storeys[0].scale.y = top;
      if (v.topLamps) v.topLamps.position.y = top;
      this.placeLabel(v, top);
    } else if (v.kind === 'rider' && v.bikeHolder) {
      v.bike = this.takeBike(level);
      // Enemy riders wear their number as well as showing it overhead.
      v.bike.setJacket(String(level), primeColor(level));
      v.bikeHolder.add(v.bike.group);
      this.placeLabel(v, v.bike.height);
    }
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
    this.blinkA.color.copy(AMBER).multiplyScalar(on ? 3 : 0.25);
    this.blinkB.color.copy(AMBER).multiplyScalar(on ? 0.25 : 3);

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
      const flicker = v.flickers ? 0.85 + 0.15 * Math.sin(t * 13 + v.phase) * Math.sin(t * 7.3 + v.phase * 2) : 1;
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
      .filter((v) => v.lightPower > 0 && v.group.position.z < 8 && v.group.position.z > -90)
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
      light.color.copy(v.light);
      const near = 1 - THREE.MathUtils.smoothstep(Math.abs(z), 45, 90);
      const flicker = v.flickers ? 0.8 + 0.2 * Math.sin(t * 17 + v.phase) * Math.sin(t * 9.1 + v.phase) : 0.9;
      light.intensity = v.lightPower * near * flicker;
    }
  }
}
