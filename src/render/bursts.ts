/**
 * Impact effects: flashes, shockwave rings on the road, pillars of light and
 * flying debris. Most stay where they happened on the road, so they fall away
 * behind as you ride on; some follow the bikes instead.
 */
import * as THREE from 'three';
import { nearLens } from './crashShake';
import { NO_REFLECT } from './world';
import type { Floor } from './sparkFloor';

/**
 * How far out from its middle a flash's glow can be seen, as a share of its sprite's half-height (the glow
 * texture, makeGlowTexture in world.ts, is down to about a tenth by 0.6 of the way out). A flash near the road is
 * kept above it by this much (Ed, 2026-12-07), so the road never cuts a hard line through the glow.
 */
export const GLOW_REACH = 0.75;
/** how far above the drawn surface anything thrown rests, metres (clear of the road's own paint and puddles) */
export const REST_ABOVE = 0.02;
/** half the shard box's size on each axis (BoxGeometry(1, 0.35, 0.7)) */
const HALF = [0.5, 0.175, 0.35];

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
  /** how long it takes to swell to its size (s): its whole life unless given (a long-lived fight flash swells fast) */
  grow: number;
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
 * 40 since the fights were made more pronounced (2026-12-14), 64 since they were made big (2026-12-15): their flashes,
 * at most 44 at once (duels.ts), and a smash.
 */
export const SPARE_BURSTS = 64;
export const SPARE_RINGS = 32;
/** points along a ring's diameter checked against the road under it */
const RING_SAMPLES = 6;
/** steeper than this across a ring (a broken deck's edge), it is laid flat at the highest road under it instead of tilted */
const RING_STEEP = 0.4;
/** a shard's matrix while hidden */
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** The highest the surface is under a shard `across` and `along` metres either side of its middle (at its corners). */
function highest(floor: Floor, x: number, d: number, across: number, along: number): number {
  return Math.max(
    floor(x, d),
    floor(x - across, d - along), floor(x + across, d - along),
    floor(x - across, d + along), floor(x + across, d + along),
  );
}

/**
 * Size a flash and keep its visible glow above the surface: where it would reach below, it is drawn from the
 * surface up to where its top was, so a flash at the road's edge rests on it rather than being cut by it.
 * Over no surface (an open drawbridge's channel) it is left as it is.
 */
export function restOnFloor(sprite: THREE.Sprite, y: number, ground: number, width: number, height: number): void {
  sprite.scale.set(width, height, 1);
  sprite.position.y = y;
  if (!Number.isFinite(ground)) return;
  const reach = (GLOW_REACH * height) / 2;
  const bottom = ground + REST_ABOVE;
  if (y - reach >= bottom) return;
  const half = (y + reach - bottom) / 2;
  if (half <= 0.01) {
    sprite.scale.set(width, 0.0001, 1);
    sprite.position.y = bottom;
    return;
  }
  sprite.position.y = bottom + half;
  sprite.scale.y = (2 * half) / GLOW_REACH;
}

export class Bursts {
  readonly group = new THREE.Group();
  private live: Burst[] = [];
  private spare: Burst[] = [];
  private rings: Ring[] = [];
  private spareRings: Ring[] = [];
  private ringGeo = new THREE.RingGeometry(0.82, 1, 40);
  private shards: THREE.InstancedMesh;
  /** each shard: `h` its height above the ground (absolute, so it falls off a deck's edge rather than with it) */
  private shard = Array.from({ length: SHARDS }, () => ({
    life: 0, x: 0, px: 0, h: 0, d: 0, vx: 0, vy: 0, vd: 0, spin: 0, rot: 0, size: 0.1, fresh: false,
  }));
  /** the surface and the bikes' height above the ground as of the last update (debris is thrown from them) */
  private lift: (d: number) => number = () => 0;
  private floor: Floor = (_x, d) => this.lift(d);
  private base = 0;
  private dist = 0;
  private nextShard = 0;
  /** at a crash, where the camera is: what comes right up to it shrinks away (crashShake.ts) */
  lens: THREE.Vector3 | null = null;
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
    return { sprite, core, d: 0, y: 0, follow: false, age: 0, life: 0.35, size: 6, tall: 1, grow: 0 };
  }

  /**
   * A flash. @param d distance along the road where it happened
   * @param options.core how bright its white-hot middle is (1.6 unless given)
   * @param options.grow how long it takes to swell to its size (s; its whole life unless given)
   */
  spawn(x: number, y: number, d: number, color: THREE.Color, size = 6, life = 0.35, options: { follow?: boolean; tall?: number; core?: number; grow?: number } = {}): void {
    const b = this.spare.pop() ?? this.make();
    b.d = d;
    b.y = y;
    b.follow = options.follow ?? false;
    b.tall = options.tall ?? 1;
    b.grow = options.grow ?? 0;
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
    // Placed now, as the next update would, so it is never drawn a frame at its last use's size or under the road.
    this.place(b, 0);
  }

  /** A flash `k` (0..1) of the way through its life: where, how big, how bright, resting on the surface. */
  private place(b: Burst, k: number): void {
    const dist = this.dist;
    const g = b.grow > 0 ? Math.min(1, b.age / b.grow) : k;
    const ease = 1 - (1 - g) * (1 - g);
    b.sprite.position.z = b.core.position.z = b.follow ? 0 : -(b.d - dist);
    const y = b.y + (b.follow ? 0 : this.lift(b.d));
    const ground = this.floor(b.sprite.position.x, b.follow ? dist : b.d);
    const s = b.size * (0.3 + ease);
    restOnFloor(b.sprite, y, ground, s / Math.sqrt(b.tall), s * b.tall);
    const c = b.size * 0.45 * (0.5 + ease * 0.6);
    restOnFloor(b.core, y, ground, c / Math.sqrt(b.tall), c * b.tall);
    b.sprite.material.opacity = 1 - k;
    b.core.material.opacity = Math.max(0, 1 - k * 2.2);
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
    this.placeRing(r, 0);
  }

  /**
   * A ring `k` (0..1) of the way through its life, laid on the road as it is drawn under it: tilted to the slope
   * across the ring (a road ramp, a drawbridge leaf) and raised wherever the road bulges above that, so no part of it
   * is under the surface. It lies on the road itself (a jump ramp in another lane stands up through it, as anything
   * on the road would), and is not drawn over an open drawbridge's channel.
   */
  private placeRing(r: Ring, k: number): void {
    const ease = 1 - (1 - k) * (1 - k);
    const radius = 0.4 + r.size * ease;
    const lift = this.lift;
    r.mesh.position.z = -(r.d - this.dist);
    const x = r.mesh.position.x;
    if (!Number.isFinite(this.floor(x, r.d)) || !Number.isFinite(this.floor(x, r.d - radius)) || !Number.isFinite(this.floor(x, r.d + radius))) {
      r.mesh.visible = false;
      return;
    }
    r.mesh.visible = true;
    const back = lift(r.d - radius);
    const front = lift(r.d + radius);
    const steep = Math.abs(front - back) > RING_STEEP * 2 * radius;
    const tilt = steep ? 0 : (front - back) / 2;
    let above = -Infinity;
    for (let j = 0; j <= RING_SAMPLES; j++) {
      const u = -1 + (2 * j) / RING_SAMPLES;
      above = Math.max(above, lift(r.d + u * radius) - ((back + front) / 2 + tilt * u));
    }
    r.mesh.position.y = 0.06 + (back + front) / 2 + above;
    r.mesh.rotation.x = Math.atan2(2 * tilt, 2 * radius);
    r.mesh.scale.setScalar(radius);
    (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (1 - k);
  }

  /**
   * Fragments thrown forward and up.
   * @param speed how fast the thing that hit it was going
   * @param glow  glowing sparks (true) or chunks of the thing itself, lit only by the flash (false)
   * @param spread how fast across (m/s, either way at most twice this): 8 unless given (a fight's hit keeps them close)
   * @param linger how many times as long they last (1 unless given: a big fight's chunks and embers linger)
   */
  debris(x: number, y: number, d: number, color: THREE.Color, count: number, speed: number, size = 0.22, glow = true, spread = 8, linger = 1): void {
    let hid = false;
    for (let i = 0; i < count; i++) {
      const s = this.shard[this.nextShard];
      const idx = this.nextShard;
      this.nextShard = (this.nextShard + 1) % SHARDS;
      // Taking over a shard still flying: hidden until the next update places the new one, not drawn where the old one was.
      if (s.life > 0) this.shards.setMatrixAt(idx, ZERO);
      hid ||= s.life > 0;
      s.life = (0.6 + Math.random() * 0.7) * linger;
      s.x = x + (Math.random() - 0.5) * 0.8;
      // where it was last, for a bounce off a wall: thrown from x (a pipe's tip by a barrier never starts inside it)
      s.px = x;
      // y is above the road at d (its height, not a jump ramp's face: a shard thrown from a lip is lifted onto it).
      s.h = y + Math.random() * 0.8 + this.lift(d) + this.base;
      s.d = d;
      s.fresh = true;
      s.vx = (Math.random() - 0.5) * 2 * spread;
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
    if (hid) this.shards.instanceMatrix.needsUpdate = true;
  }

  /**
   * @param lift  how much higher (or lower) the road is at a given distance than where the bikes are
   * @param floor the drawn surface under a point (sparkFloor.ts): what the bursts land on, -Infinity where there is none
   * @param base  how high the bikes are above the ground (View.elevation), so what is thrown keeps its own height
   */
  update(dist: number, dt: number, lift: (d: number) => number = () => 0, floor: Floor = (_x, d) => lift(d), base = 0): void {
    this.lift = lift;
    this.floor = floor;
    this.base = base;
    this.dist = dist;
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
      this.place(b, k);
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
      this.placeRing(r, k);
    }

    let any = false;
    for (let i = 0; i < SHARDS; i++) {
      const s = this.shard[i];
      if (s.life <= 0) continue;
      any = true;
      s.life -= dt;
      s.vy -= 26 * dt;
      s.x += s.vx * dt;
      s.h += s.vy * dt;
      s.d += s.vd * dt;
      s.vd *= Math.exp(-dt * 1.5);
      s.rot += s.spin * dt;
      const shrink = s.life > 0 ? Math.min(1, s.life * 3) : 0;
      this.dummy.rotation.set(s.rot, s.rot * 0.7, s.rot * 1.3);
      this.dummy.scale.setScalar(s.size * shrink);
      this.dummy.position.set(s.x, 0, -(s.d - dist));
      this.dummy.updateMatrix();
      // The surface under it, and how far its lowest corner reaches below its middle as it tumbles.
      const m = this.dummy.matrix.elements;
      const reach = Math.abs(m[1]) * HALF[0] + Math.abs(m[5]) * HALF[1] + Math.abs(m[9]) * HALF[2];
      // ...and the highest the surface is under it (on a slope, or by a jump ramp's side, a corner is over higher ground).
      const across = Math.abs(m[0]) * HALF[0] + Math.abs(m[4]) * HALF[1] + Math.abs(m[8]) * HALF[2];
      const along = Math.abs(m[2]) * HALF[0] + Math.abs(m[6]) * HALF[1] + Math.abs(m[10]) * HALF[2];
      let ground = highest(floor, s.x, s.d, across, along) + base;
      const low = s.h - reach;
      // how far below the surface it would be for it to have gone into the side of something rather than onto it
      const side = s.fresh ? Infinity : 0.4 + Math.abs(s.vd) * dt * 0.35;
      if (ground - low > 0.4 + Math.abs(s.vd) * dt * 0.35 && s.x !== s.px) {
        // Thrown across into a wall (a barrier, a jump ramp's side), or thrown out from beside one into it: it bounces
        // back off it, landing as it would have where it was.
        const back = highest(floor, s.px, s.d, across, along) + base;
        if (back - low < 0.4) {
          s.x = s.px;
          s.vx = -s.vx * 0.3;
          ground = back;
          this.dummy.position.x = s.x;
        }
      }
      if (low < ground + REST_ABOVE) {
        // Run into it along the road (a jump ramp's lip, a drawbridge leaf's tip): it dies there.
        if (ground - low > side) {
          s.life = 0;
          this.dummy.scale.setScalar(0);
          this.dummy.updateMatrix();
          this.shards.setMatrixAt(i, this.dummy.matrix);
          continue;
        }
        // Onto it: a bounce, losing most of its height, and skidding on along it.
        s.h = ground + REST_ABOVE + reach;
        s.vy = Math.abs(s.vy) * 0.35;
        s.vx *= 0.6;
      }
      s.fresh = false;
      s.px = s.x;
      this.dummy.position.y = s.h - base;
      if (this.lens) this.dummy.scale.multiplyScalar(nearLens(this.dummy.position.distanceTo(this.lens)));
      this.dummy.updateMatrix();
      this.shards.setMatrixAt(i, this.dummy.matrix);
    }
    if (any) this.shards.instanceMatrix.needsUpdate = true;
  }
}
