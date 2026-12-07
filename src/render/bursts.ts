/**
 * Impact effects: flashes, shockwave rings on the road, pillars of light and
 * flying debris. Most stay where they happened on the road, so they fall away
 * behind as you ride on; some follow the bikes instead.
 */
import * as THREE from 'three';
import { NO_REFLECT } from './world';

interface Burst {
  sprite: THREE.Sprite;
  core: THREE.Sprite;
  d: number;
  y: number;
  follow: boolean;
  age: number;
  life: number;
  size: number;
  /** stretch upward into a pillar */
  tall: number;
}

interface Ring {
  mesh: THREE.Mesh;
  d: number;
  age: number;
  life: number;
  size: number;
}

const SHARDS = 220;
/**
 * Flashes and rings made up front (more are made if ever needed). A smash uses three flashes and two rings
 * for up to half a second, so this covers several smashes at once, a pack through a smash wall included.
 * Made in play they were new materials in the frame of a smash, a cost no smash should carry (Ed, 2026-12-07).
 */
export const SPARE_BURSTS = 24;
export const SPARE_RINGS = 32;

export class Bursts {
  readonly group = new THREE.Group();
  private live: Burst[] = [];
  private spare: Burst[] = [];
  private rings: Ring[] = [];
  private spareRings: Ring[] = [];
  private ringGeo = new THREE.RingGeometry(0.82, 1, 40);
  private shards: THREE.InstancedMesh;
  private shard = Array.from({ length: SHARDS }, () => ({
    life: 0, x: 0, y: 0, d: 0, vx: 0, vy: 0, vd: 0, spin: 0, rot: 0, size: 0.1,
  }));
  private nextShard = 0;
  private dummy = new THREE.Object3D();
  private shardColor = new THREE.Color();

  constructor(private glowTex: THREE.Texture) {
    this.ringGeo.rotateX(-Math.PI / 2);
    this.shards = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.35, 0.7),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      SHARDS,
    );
    this.shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shards.frustumCulled = false;
    const black = new THREE.Color(0, 0, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < SHARDS; i++) {
      this.shards.setMatrixAt(i, this.dummy.matrix);
      this.shards.setColorAt(i, black);
    }
    this.group.add(this.shards);
    for (let i = 0; i < SPARE_BURSTS; i++) {
      const b = this.make();
      b.sprite.visible = b.core.visible = false;
      this.spare.push(b);
    }
    for (let i = 0; i < SPARE_RINGS; i++) this.spareRings.push(this.makeRing());
  }

  /** How many flashes and rings exist, in use or spare (for tests). */
  get made(): { bursts: number; rings: number } {
    return { bursts: this.live.length + this.spare.length, rings: this.rings.length + this.spareRings.length };
  }

  private spriteMaterial(): THREE.SpriteMaterial {
    return new THREE.SpriteMaterial({
      map: this.glowTex,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    });
  }

  private ringMaterial(): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  }

  /** A flash and a ring as made in play, handed back (not kept), for compiling their shaders early (View.warmUp). */
  warmUpSamples(stub: THREE.BufferGeometry): THREE.Object3D[] {
    return [new THREE.Sprite(this.spriteMaterial()), new THREE.Mesh(stub, this.ringMaterial())];
  }

  private make(): Burst {
    const sprite = new THREE.Sprite(this.spriteMaterial());
    const core = new THREE.Sprite(this.spriteMaterial());
    this.group.add(sprite, core);
    return { sprite, core, d: 0, y: 0, follow: false, age: 0, life: 0.35, size: 6, tall: 1 };
  }

  /**
   * A flash. @param d distance along the road where it happened
   * @param options.core how bright its white-hot middle is (1.6 unless given)
   */
  spawn(x: number, y: number, d: number, color: THREE.Color, size = 6, life = 0.35, options: { follow?: boolean; tall?: number; core?: number } = {}): void {
    const b = this.spare.pop() ?? this.make();
    b.d = d;
    b.y = y;
    b.follow = options.follow ?? false;
    b.tall = options.tall ?? 1;
    b.age = 0;
    b.life = life;
    b.size = size;
    b.sprite.position.set(x, y, 0);
    b.core.position.set(x, y, 0);
    b.sprite.material.color.copy(color).multiplyScalar(1.4);
    const core = options.core ?? 1.6;
    b.core.material.color.setRGB(core, core, core);
    b.sprite.visible = b.core.visible = true;
    this.live.push(b);
  }

  private makeRing(): Ring {
    const mesh = new THREE.Mesh(this.ringGeo, this.ringMaterial());
    mesh.layers.set(NO_REFLECT);
    mesh.renderOrder = 2;
    mesh.visible = false;
    this.group.add(mesh);
    return { mesh, d: 0, age: 0, life: 0.45, size: 7 };
  }

  /** A ring of light racing outward across the road surface. */
  ring(x: number, d: number, color: THREE.Color, size = 7, life = 0.45): void {
    const r = this.spareRings.pop() ?? this.makeRing();
    r.d = d;
    r.age = 0;
    r.life = life;
    r.size = size;
    r.mesh.position.set(x, 0.06, 0);
    (r.mesh.material as THREE.MeshBasicMaterial).color.copy(color).multiplyScalar(1.6);
    r.mesh.visible = true;
    this.rings.push(r);
  }

  /**
   * Fragments thrown forward and up.
   * @param speed how fast the thing that hit it was going
   * @param glow  glowing sparks (true) or chunks of the thing itself, lit only by the flash (false)
   */
  debris(x: number, y: number, d: number, color: THREE.Color, count: number, speed: number, size = 0.22, glow = true): void {
    for (let i = 0; i < count; i++) {
      const s = this.shard[this.nextShard];
      const idx = this.nextShard;
      this.nextShard = (this.nextShard + 1) % SHARDS;
      s.life = 0.6 + Math.random() * 0.7;
      s.x = x + (Math.random() - 0.5) * 0.8;
      s.y = y + Math.random() * 0.8;
      s.d = d;
      s.vx = (Math.random() - 0.5) * 16;
      s.vy = 3 + Math.random() * 9;
      // Knocked forward at a good part of your speed, then left behind.
      s.vd = speed * (0.35 + Math.random() * 0.55);
      s.spin = (Math.random() - 0.5) * 30;
      s.rot = Math.random() * 6;
      s.size = size * (0.5 + Math.random());
      const hot = Math.random();
      this.shards.setColorAt(idx, this.shardColor.copy(color).multiplyScalar(glow ? 0.6 + hot * 2.2 : 0.35 + hot * 0.5));
    }
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
  }

  /** @param lift how much higher (or lower) the road is at a given distance than where the bikes are */
  update(dist: number, dt: number, lift: (d: number) => number = () => 0): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i];
      b.age += dt;
      const k = b.age / b.life;
      if (k >= 1) {
        b.sprite.visible = b.core.visible = false;
        this.spare.push(b);
        this.live.splice(i, 1);
        continue;
      }
      const z = b.follow ? 0 : -(b.d - dist);
      const ease = 1 - (1 - k) * (1 - k);
      b.sprite.position.z = b.core.position.z = z;
      b.sprite.position.y = b.core.position.y = b.y + (b.follow ? 0 : lift(b.d));
      const s = b.size * (0.3 + ease);
      b.sprite.scale.set(s / Math.sqrt(b.tall), s * b.tall, 1);
      const c = b.size * 0.45 * (0.5 + ease * 0.6);
      b.core.scale.set(c / Math.sqrt(b.tall), c * b.tall, 1);
      b.sprite.material.opacity = 1 - k;
      b.core.material.opacity = Math.max(0, 1 - k * 2.2);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const k = r.age / r.life;
      if (k >= 1) {
        r.mesh.visible = false;
        this.spareRings.push(r);
        this.rings.splice(i, 1);
        continue;
      }
      const ease = 1 - (1 - k) * (1 - k);
      r.mesh.position.z = -(r.d - dist);
      r.mesh.position.y = 0.06 + lift(r.d);
      r.mesh.scale.setScalar(0.4 + r.size * ease);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (1 - k);
    }

    let any = false;
    for (let i = 0; i < SHARDS; i++) {
      const s = this.shard[i];
      if (s.life <= 0) continue;
      any = true;
      s.life -= dt;
      s.vy -= 26 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.d += s.vd * dt;
      s.vd *= Math.exp(-dt * 1.5);
      if (s.y < 0.06) {
        s.y = 0.06;
        s.vy = Math.abs(s.vy) * 0.35;
        s.vx *= 0.6;
      }
      s.rot += s.spin * dt;
      const shrink = s.life > 0 ? Math.min(1, s.life * 3) : 0;
      this.dummy.position.set(s.x, s.y + lift(s.d), -(s.d - dist));
      this.dummy.rotation.set(s.rot, s.rot * 0.7, s.rot * 1.3);
      this.dummy.scale.setScalar(s.size * shrink);
      this.dummy.updateMatrix();
      this.shards.setMatrixAt(i, this.dummy.matrix);
    }
    if (any) this.shards.instanceMatrix.needsUpdate = true;
  }
}
