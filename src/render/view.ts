/**
 * Draws the simulation. It reads the state and listens to events; it never
 * changes the rules. Swap anything in here without touching src/sim.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { roadLaneCount, type SimEvent, type SimState } from '../sim/sim';
import type { Tuning } from '../sim/tuning';
import { generateBike, type Bike } from './bike';
import { Bursts } from './bursts';
import { primeColor, primeTier } from './colors';
import { Fires } from './fires';
import { makeLabel, powerText, setLabel } from './labels';
import { Trail } from './trail';
import { makeGlowTexture, makeGroundGlow, palette, World } from './world';

export const look = {
  bloomStrength: 0.55,
  bloomRadius: 0.55,
  bloomThreshold: 0.9,
  exposure: 1.0,
  trailLength: 4.5,
  shake: 1,
};

/** One bike of the formation as drawn. */
interface Slot {
  prime: number;
  power: number;
  bike: Bike;
  root: THREE.Group;
  label: THREE.Sprite;
  under: THREE.Mesh;
  trail: Trail;
  color: THREE.Color;
  /** leftover sideways offset, eased away, so bikes slide into new places */
  settle: number;
  /** 0..1 while a newly arrived bike pops in */
  pop: number;
  x: number;
}

/** The bike for a prime is always the same: the prime is its seed. */
export function bikeForPrime(prime: number): Bike {
  return generateBike(prime, { tier: primeTier(prime), neonColor: primeColor(prime).getHex() });
}

export class View {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(65, 1, 0.1, 900);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private glowTex = makeGlowTexture();
  private world!: World;
  private fires: Fires;
  private bursts: Bursts;
  private bikes = new Map<number, Bike>();
  private slots: Slot[] = [];
  private spareRoots: { root: THREE.Group; label: THREE.Sprite; under: THREE.Mesh; trail: Trail }[] = [];
  private formationKey = '';
  private roadCentre = 0;
  private headBeam = new THREE.SpotLight(0xfff0d8, 520, 80, 0.5, 0.75, 1.4);
  private tailGlow = new THREE.PointLight(0xff1a2e, 3, 7, 1.6);
  private beamPool: THREE.Mesh;
  private shake = 0;
  private fovKick = 0;
  private crashTime = -1;
  private lastLeadX = 0;
  private lean = 0;
  private camX = 0;
  private frameCount = 0;
  private frameTime = 0;

  constructor(canvas: HTMLCanvasElement, private t: Tuning, state: SimState) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = look.exposure;

    this.scene.background = new THREE.Color(palette.night);
    this.scene.fog = new THREE.Fog(palette.haze, 60, 330);
    this.scene.add(new THREE.HemisphereLight(0x3d3a9a, 0x140a12, 0.8));

    this.fires = new Fires(this.glowTex);
    this.bursts = new Bursts(this.glowTex);
    this.scene.add(this.fires.group, this.bursts.group);
    this.scene.add(this.headBeam, this.headBeam.target, this.tailGlow);
    this.beamPool = makeGroundGlow(this.glowTex, 0xfff0d8, 5, 16, 0.1);
    this.scene.add(this.beamPool);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), look.bloomStrength, look.bloomRadius, look.bloomThreshold);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.reset(state);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Start drawing a fresh run. Rebuilds the road if the lane count changed. */
  reset(state: SimState): void {
    const lanes = roadLaneCount(state);
    if (!this.world || this.world.laneCount !== lanes) {
      this.world?.dispose();
      this.world = new World(lanes, this.t, this.glowTex);
      this.scene.add(this.world.group);
    }
    for (const slot of this.slots) this.releaseSlot(slot);
    this.slots = [];
    this.roadCentre = (state.roadLeft + state.roadRight) / 2;
    this.crashTime = -1;
    this.shake = 0;
    this.lean = 0;
    this.formationKey = '';
    this.lastLeadX = this.laneToX(state.leadX);
    this.camX = this.lastLeadX;
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** If the device can't hold a smooth frame rate, render at a lower resolution. */
  private adaptQuality(dt: number): void {
    this.frameCount++;
    this.frameTime += dt;
    if (this.frameCount < 90) return;
    const average = this.frameTime / this.frameCount;
    this.frameCount = 0;
    this.frameTime = 0;
    const ratio = this.renderer.getPixelRatio();
    if (average > 1 / 45 && ratio > 1) {
      this.renderer.setPixelRatio(Math.max(1, ratio - 0.5));
      this.resize();
    }
  }

  private laneToX = (lane: number): number => (lane - this.roadCentre) * this.t.laneWidth;

  handle(events: readonly SimEvent[], state: SimState): void {
    for (const e of events) {
      if (e.type === 'edgeBump' || e.type === 'blocked') this.shake = Math.max(this.shake, 0.14);
      else if (e.type === 'nearMiss') this.fovKick = Math.max(this.fovKick, 1.2);
      else if (e.type === 'transform') this.fovKick = Math.max(this.fovKick, 2.5);
      else if (e.type === 'smash') {
        this.shake = Math.max(this.shake, 0.3);
        this.fovKick = Math.max(this.fovKick, 3);
        this.bursts.spawn(this.laneToX(e.obstacle.lane), 1.2, e.obstacle.d, primeColor(e.obstacle.level), 7, 0.32);
      } else if (e.type === 'hit') {
        this.shake = Math.max(this.shake, 0.6);
        const slot = this.slots.find((s) => s.prime === e.prime);
        const x = slot ? slot.x : this.laneToX(e.obstacle.lane);
        this.bursts.spawn(x, 1.0, e.obstacle.d, primeColor(e.prime), e.lostBike ? 10 : 6, 0.45);
      } else if (e.type === 'crash') {
        this.shake = 0.9;
        this.crashTime = state.time;
      }
    }
  }

  // --- Formation --------------------------------------------------------------

  private takeRoot() {
    const spare = this.spareRoots.pop();
    if (spare) {
      spare.root.visible = true;
      spare.trail.reset();
      return spare;
    }
    const root = new THREE.Group();
    const label = makeLabel(1.05);
    const under = makeGroundGlow(this.glowTex, 0xffffff, 2.2, 4.0, 1);
    const trail = new Trail(0xffffff);
    root.add(label);
    this.scene.add(root, under, trail.mesh);
    return { root, label, under, trail };
  }

  private releaseSlot(slot: Slot): void {
    slot.root.remove(slot.bike.group);
    slot.root.visible = false;
    slot.under.visible = false;
    slot.trail.mesh.visible = false;
    this.spareRoots.push({ root: slot.root, label: slot.label, under: slot.under, trail: slot.trail });
  }

  private getBike(prime: number): Bike {
    let bike = this.bikes.get(prime);
    if (!bike) {
      // Keep the cache small: forget models that aren't on the road.
      if (this.bikes.size > 40) {
        const inUse = new Set(this.slots.map((s) => s.prime));
        for (const [p, b] of this.bikes) {
          if (!inUse.has(p)) {
            b.dispose();
            this.bikes.delete(p);
          }
        }
      }
      bike = bikeForPrime(prime);
      this.bikes.set(prime, bike);
    }
    return bike;
  }

  /** Match the drawn bikes to the state's prime factors. */
  private syncFormation(state: SimState, leadX: number): void {
    const key = state.factors.map((f) => `${f.p}^${f.e}`).join('.') + (state.facing > 0 ? '>' : '<');
    if (key === this.formationKey) return;
    // After a wipeout there are no factors: keep the last bikes on screen to tumble.
    if (!state.factors.length) return;
    this.formationKey = key;

    const old = new Map(this.slots.map((s) => [s.prime, s]));
    const next: Slot[] = [];
    state.factors.forEach((f, i) => {
      const target = this.laneToX(leadX + state.facing * i);
      const kept = old.get(f.p);
      if (kept) {
        old.delete(f.p);
        kept.settle = kept.x - target;
        kept.power = f.e;
        setLabel(kept.label, powerText(f.p, f.e), kept.color);
        next.push(kept);
        return;
      }
      const bike = this.getBike(f.p);
      const parts = this.takeRoot();
      const color = primeColor(f.p);
      parts.root.add(bike.group);
      parts.label.position.set(0, bike.height + 0.75, 0);
      setLabel(parts.label, powerText(f.p, f.e), color);
      (parts.under.material as THREE.MeshBasicMaterial).color.copy(color).multiplyScalar(0.4);
      parts.trail.setColor(color.getHex());
      next.push({ prime: f.p, power: f.e, bike, color, settle: 0, pop: 0, x: target, ...parts });
    });
    for (const gone of old.values()) this.releaseSlot(gone);
    this.slots = next;
  }

  /** @param alpha how far we are between the last two simulation steps, 0..1 */
  render(state: SimState, alpha: number, dt: number): void {
    const dist = state.prevDist + (state.dist - state.prevDist) * alpha;
    const leadLane = state.prevLeadX + (state.leadX - state.prevLeadX) * alpha;

    this.bloom.strength = look.bloomStrength;
    this.bloom.radius = look.bloomRadius;
    this.bloom.threshold = look.bloomThreshold;
    this.renderer.toneMappingExposure = look.exposure;

    this.world.update(dist);
    this.fires.update(state.obstacles, dist, this.laneToX, dt);
    this.bursts.update(dist, dt);
    this.syncFormation(state, leadLane);

    // --- Bikes --------------------------------------------------------------
    const alive = this.crashTime < 0;
    const leadX = this.laneToX(leadLane);
    const lateralSpeed = dt > 0 ? (leadX - this.lastLeadX) / dt : 0;
    this.lastLeadX = leadX;
    const targetLean = alive ? THREE.MathUtils.clamp(-lateralSpeed * 0.022, -0.6, 0.6) : 0;
    this.lean += (targetLean - this.lean) * Math.min(1, dt * 14);
    const streak = alive ? look.trailLength * (0.5 + state.speed / this.t.maxSpeed) : 0.01;
    const sinceCrash = alive ? 0 : state.time - this.crashTime;

    let left = Infinity;
    let right = -Infinity;
    let leadSlot: Slot | undefined;
    this.slots.forEach((slot, i) => {
      if (alive) {
        slot.settle *= Math.exp(-dt * 16);
        slot.x = leadX + state.facing * i * this.t.laneWidth + slot.settle;
      }
      slot.pop = Math.min(1, slot.pop + dt / 0.16);
      const grow = 0.55 + 0.45 * (1 - (1 - slot.pop) * (1 - slot.pop));
      slot.root.position.set(slot.x, 0, 0);
      slot.root.scale.setScalar(grow);
      if (alive) {
        slot.root.rotation.set(0, this.lean * 0.35, this.lean);
      } else {
        const side = i % 2 ? -1 : 1;
        const tip = Math.min(1, sinceCrash / 0.35);
        slot.root.rotation.set(0, side * tip * 0.9, -side * tip * 1.35);
        slot.root.position.y = 0.15 * tip;
      }
      slot.label.visible = alive;
      for (let w = 0; w < 2; w++) {
        slot.bike.wheels[w].rotation.z -= (state.speed * dt) / slot.bike.wheelRadii[w];
      }
      slot.under.visible = true;
      slot.under.position.set(slot.x, 0.03, 0);
      const tail = slot.bike.tailLight;
      slot.trail.mesh.visible = alive;
      slot.trail.update(dist, slot.x, tail.y, tail.z + 0.05, slot.bike.tailWidth * 0.7, streak);
      left = Math.min(left, slot.x);
      right = Math.max(right, slot.x);
      if (i === 0) leadSlot = slot;
    });
    const centre = this.slots.length ? (left + right) / 2 : leadX;
    const span = this.slots.length ? right - left : 0;

    // --- Bike lights: one beam and one tail glow for the whole formation -----
    const head = leadSlot ? leadSlot.bike.headLight : new THREE.Vector3(0, 0.8, -1);
    this.headBeam.position.set(centre, head.y + 0.1, head.z);
    this.headBeam.target.position.set(centre + this.lean * -6, 0, head.z - 34);
    this.headBeam.angle = Math.min(0.9, 0.5 + span * 0.035);
    this.headBeam.intensity = alive ? 520 + span * 60 : 150;
    this.beamPool.position.set(centre, 0.035, head.z - 9);
    this.beamPool.scale.x = 1 + span / 5;
    this.beamPool.visible = alive;
    this.tailGlow.position.set(centre, 0.8, 1.6);
    if (leadSlot) this.tailGlow.color.copy(leadSlot.color);

    // --- Camera -------------------------------------------------------------
    // Tall phone screens get a higher, further camera so more lanes stay in view.
    const tall = 1 - THREE.MathUtils.clamp((this.camera.aspect - 0.5) / 0.9, 0, 1);
    const speedK = THREE.MathUtils.clamp(
      (state.speed - this.t.startSpeed) / (this.t.maxSpeed - this.t.startSpeed), 0, 1);
    this.camX += (centre - this.camX) * Math.min(1, dt * 9);
    const follow = THREE.MathUtils.lerp(0.6, 0.72, tall);
    // Pull back a little when the formation is wide.
    const wide = span * THREE.MathUtils.lerp(0.25, 0.55, tall);
    const camY = THREE.MathUtils.lerp(2.7, 4.6, tall) + wide * 0.35;
    const camZ = THREE.MathUtils.lerp(6.0, 9.0, tall) - speedK * 0.6 + wide;
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const s = this.shake * this.shake * look.shake;
    const sx = (Math.random() - 0.5) * s;
    const sy = (Math.random() - 0.5) * s;
    this.camera.position.set(this.camX * follow + sx, camY + sy, camZ);
    this.camera.lookAt(this.camX * (follow + 0.14), THREE.MathUtils.lerp(1.5, 2.0, tall), -16);
    this.camera.rotation.z += -this.lean * 0.06;
    this.fovKick = Math.max(0, this.fovKick - dt * 6);
    const fov = THREE.MathUtils.lerp(62, 80, tall) + speedK * 9 + this.fovKick;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    this.composer.render(dt);
    this.adaptQuality(dt);
  }
}
