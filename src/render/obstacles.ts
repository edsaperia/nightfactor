/**
 * Everything in the road: burning barrels, barriers, wrecks and enemy riders.
 * Each is tinted and numbered for its prime, and scaled to match. Models are
 * pooled and reused, and a handful of real lights follow whatever is nearest.
 */
import * as THREE from 'three';
import type { Obstacle, ObstacleKind } from '../sim/sim';
import { generateBike, type Bike } from './bike';
import { primeColor, primeTier } from './colors';
import { makeLabel, setHologram } from './labels';
import { makeGroundGlow } from './world';

const REAL_LIGHTS = 3;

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
  flames: THREE.ShaderMaterial[];
  /** bright parts that take the prime's colour */
  accents: THREE.MeshBasicMaterial[];
  color: THREE.Color;
  level: number;
  phase: number;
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

export class Obstacles {
  readonly group = new THREE.Group();
  private spare: Record<ObstacleKind, Visual[]> = { barrel: [], barrier: [], wreck: [], rider: [] };
  private spareBikes = new Map<number, Bike[]>();
  private live = new Map<number, Visual>();
  private lights: THREE.PointLight[] = [];
  private time = { value: 0 };
  private arrowTex = makeArrowTexture();

  // Shared pieces.
  private barrelGeo = new THREE.CylinderGeometry(0.44, 0.4, 1.05, 14, 1, true);
  private rimGeo = new THREE.TorusGeometry(0.44, 0.03, 5, 14);
  private emberGeo = new THREE.CircleGeometry(0.42, 14);
  private flameGeo = new THREE.PlaneGeometry(1.7, 2.0);
  private boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private beamGeo = new THREE.CylinderGeometry(0.85, 0.06, 1, 10, 1, true);
  private wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 12);
  private barrierGeo: THREE.ExtrudeGeometry;
  private rust = new THREE.MeshStandardMaterial({ color: 0x3a1d12, roughness: 0.85, metalness: 0.2, side: THREE.DoubleSide });
  private dark = new THREE.MeshStandardMaterial({ color: 0x1c1a1d, roughness: 0.6, metalness: 0.7 });
  private concrete = new THREE.MeshStandardMaterial({ color: 0x6d6a72, roughness: 0.9 });
  private charred = new THREE.MeshStandardMaterial({ color: 0x17140f, roughness: 0.7, metalness: 0.5 });
  private rubber = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.9 });

  constructor(private glowTex: THREE.Texture) {
    this.flameGeo.translate(0, 1.0, 0);
    this.beamGeo.translate(0, 0.5, 0);
    this.wheelGeo.rotateZ(Math.PI / 2);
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

  private accent(): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({ color: 0xffffff });
  }

  private addFlame(v: Visual, y: number, scale: number): void {
    const flame = new THREE.ShaderMaterial({
      vertexShader: flameVertex,
      fragmentShader: flameFragment,
      uniforms: {
        uTime: this.time,
        uSeed: { value: Math.random() * 50 },
        uColor: { value: new THREE.Color(1, 0.4, 0.05) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // Two crossed sheets, so the flame has volume from any angle.
    for (const rot of [0, Math.PI / 2]) {
      const sheet = new THREE.Mesh(this.flameGeo, flame);
      sheet.rotation.y = rot;
      sheet.position.y = y;
      sheet.scale.setScalar(scale);
      sheet.renderOrder = 2;
      v.group.add(sheet);
    }
    v.flames.push(flame);
  }

  private make(kind: ObstacleKind): Visual {
    const group = new THREE.Group();
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    const pool = makeGroundGlow(this.glowTex, 0xffffff, 8, 8, 1);
    const label = makeLabel(1.7);
    const beam = new THREE.Mesh(
      this.beamGeo,
      new THREE.MeshBasicMaterial({
        transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    const v: Visual = {
      kind, group, label, beam, glow, pool, flames: [], accents: [], color: new THREE.Color(), level: 0,
      phase: Math.random() * 10, bike: null, bikeHolder: null, arrow: null, lastLane: 0, lean: 0,
    };
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      group.add(m);
      return m;
    };

    if (kind === 'barrel') {
      add(this.barrelGeo, this.rust, 0, 0.525, 0);
      for (const y of [0.3, 0.72, 1.05]) add(this.rimGeo, this.dark, 0, y, 0).rotation.x = Math.PI / 2;
      const embers = this.accent();
      v.accents.push(embers);
      add(this.emberGeo, embers, 0, 0.92, 0).rotation.x = -Math.PI / 2;
      this.addFlame(v, 0.85, 1);
      glow.position.y = 1.7;
      label.position.y = 3.5;
    } else if (kind === 'barrier') {
      add(this.barrierGeo, this.concrete, 0, 0, 0);
      const strip = this.accent();
      v.accents.push(strip);
      add(this.boxGeo, strip, 0, 0.62, 0.11, 1.5, 0.1, 0.03);
      add(this.boxGeo, strip, 0, 0.62, -0.11, 1.5, 0.1, 0.03);
      for (const x of [-0.62, 0.62]) add(this.boxGeo, strip, x, 1.02, 0, 0.14, 0.2, 0.14);
      glow.position.y = 1.0;
      label.position.y = 2.3;
    } else if (kind === 'wreck') {
      add(this.boxGeo, this.charred, 0, 0.55, 0, 1.4, 0.5, 3.4);
      add(this.boxGeo, this.charred, 0, 1.0, 0.2, 1.25, 0.45, 1.7).rotation.x = 0.04;
      for (const x of [-0.72, 0.72]) for (const z of [-1.1, 1.1]) add(this.wheelGeo, this.rubber, x, 0.3, z);
      const lamps = this.accent();
      v.accents.push(lamps);
      for (const x of [-0.5, 0.5]) add(this.boxGeo, lamps, x, 0.62, 1.71, 0.3, 0.1, 0.03);
      add(this.boxGeo, lamps, 0, 0.3, 0, 1.2, 0.03, 3.0);
      this.addFlame(v, 1.1, 1.25);
      this.addFlame(v, 0.7, 0.8);
      v.group.children[v.group.children.length - 1].position.z = -1.2;
      v.group.children[v.group.children.length - 2].position.z = -1.2;
      glow.position.y = 1.9;
      label.position.y = 3.9;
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
      glow.position.y = 0.9;
      glow.visible = false;
      label.position.y = 2.6;
    }

    glow.scale.setScalar(5);
    // The projector beam runs from the top of the thing up to its number.
    const beamBase = label.position.y - 1.75;
    beam.position.y = beamBase;
    beam.scale.set(1, label.position.y - 0.55 - beamBase, 1);
    group.add(glow, pool, label, beam);
    this.group.add(group);
    return v;
  }

  private takeBike(prime: number): Bike {
    const spare = this.spareBikes.get(prime);
    if (spare?.length) return spare.pop()!;
    return generateBike(prime * 31 + 7, { tier: primeTier(prime), neonColor: primeColor(prime).getHex(), hostile: true });
  }

  private release(v: Visual): void {
    v.group.visible = false;
    if (v.bike && v.bikeHolder) {
      v.bikeHolder.remove(v.bike.group);
      const list = this.spareBikes.get(v.level) ?? [];
      list.push(v.bike);
      this.spareBikes.set(v.level, list);
      v.bike = null;
    }
    v.level = 0;
    this.spare[v.kind].push(v);
  }

  /** Paint an obstacle for its prime. */
  private setLevel(v: Visual, level: number): void {
    if (v.level === level) return;
    v.level = level;
    v.color.copy(primeColor(level));
    for (const f of v.flames) (f.uniforms.uColor.value as THREE.Color).copy(v.color);
    for (const a of v.accents) a.color.copy(v.color).multiplyScalar(1.8);
    v.glow.material.color.copy(v.color).multiplyScalar(0.18);
    (v.pool.material as THREE.MeshBasicMaterial).color.copy(v.color).multiplyScalar(0.3);
    setHologram(v.label, String(level), v.color);
    (v.beam.material as THREE.MeshBasicMaterial).color.copy(v.color).multiplyScalar(0.5);
    if (v.kind === 'rider' && v.bikeHolder) {
      v.bike = this.takeBike(level);
      v.bikeHolder.add(v.bike.group);
      v.label.position.y = v.bike.height + 1.3;
      v.beam.position.y = v.bike.height - 0.1;
      v.beam.scale.set(1, 0.9, 1);
    }
  }

  /** Match the drawn obstacles to the ones the simulation currently has. */
  update(obstacles: readonly Obstacle[], dist: number, speed: number, laneToX: (lane: number) => number, dt: number): void {
    this.time.value += dt;
    const t = this.time.value;

    const seen = new Set<number>();
    for (const o of obstacles) {
      seen.add(o.id);
      let v = this.live.get(o.id);
      if (!v) {
        v = this.spare[o.kind].pop() ?? this.make(o.kind);
        v.group.visible = true;
        v.lastLane = o.lane;
        v.lean = 0;
        this.live.set(o.id, v);
      }
      this.setLevel(v, o.level);
      v.group.position.set(laneToX(o.lane), 0, -(o.d - dist));
      const flicker = 0.85 + 0.15 * Math.sin(t * 13 + v.phase) * Math.sin(t * 7.3 + v.phase * 2);
      v.glow.scale.setScalar(5 * flicker);
      // Holograms shimmer, and now and then glitch.
      const glitch = Math.sin(t * 3.1 + v.phase * 7) > 0.985 ? 0.35 : 1;
      v.label.material.opacity = (0.86 + 0.14 * Math.sin(t * 31 + v.phase)) * glitch;
      v.pool.scale.setScalar(flicker);

      if (o.kind === 'rider' && v.bike && v.bikeHolder) {
        // Riders are bikes, so they are sized by their own generator, not by `size`.
        v.group.scale.setScalar(1);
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
      } else {
        v.group.scale.setScalar(o.size);
      }
    }
    for (const [id, v] of this.live) {
      if (!seen.has(id)) {
        this.release(v);
        this.live.delete(id);
      }
    }

    // Real lights go to whatever is nearest the bikes.
    const nearest = [...this.live.values()]
      .filter((v) => v.group.position.z < 8 && v.group.position.z > -90)
      .sort((a, b) => Math.abs(a.group.position.z) - Math.abs(b.group.position.z));
    for (let i = 0; i < this.lights.length; i++) {
      const light = this.lights[i];
      const v = nearest[i];
      if (!v) {
        light.intensity = 0;
        continue;
      }
      const z = v.group.position.z;
      light.position.set(v.group.position.x, 2.6, z);
      light.color.copy(v.color);
      const near = 1 - THREE.MathUtils.smoothstep(Math.abs(z), 45, 90);
      const flicker = v.flames.length ? 0.8 + 0.2 * Math.sin(t * 17 + v.phase) * Math.sin(t * 9.1 + v.phase) : 0.9;
      light.intensity = (v.flames.length ? 55 : 30) * near * flicker;
    }
    void speed;
  }
}
